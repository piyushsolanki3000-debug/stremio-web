#import "SLNativeMKV.h"
#import <stdatomic.h>
#include <math.h>
#include <stdio.h>
#import <UIKit/UIKit.h>
#include <time.h>

static double SLThreadSeconds(void) {
    struct timespec now;
    if (clock_gettime(CLOCK_THREAD_CPUTIME_ID, &now) != 0) return 0;
    return now.tv_sec + now.tv_nsec / 1e9;
}
#include <libavformat/avformat.h>
#include <libavcodec/avcodec.h>
#include <libswresample/swresample.h>
#include <libavutil/time.h>
#include "SLPacketStorage.h"
#include "SLRangePolicy.h"
#include "SLNativeRange.inc"

static const size_t SLMaxPacket = 8 * 1024 * 1024;

static CMTime SLTimestamp(int64_t value, AVRational base, int64_t origin) {
    if (value == AV_NOPTS_VALUE) return kCMTimeInvalid;
    int64_t micros = av_rescale_q(value, base, AV_TIME_BASE_Q);
    if (micros < -INT64_C(100000000000000) || micros > INT64_C(100000000000000))
        return kCMTimeInvalid;
    return CMTimeMake(micros - origin, AV_TIME_BASE);
}

static CMBlockBufferRef SLBlock(const void *data, size_t size) CF_RETURNS_RETAINED {
    if (!data || !size || size > SLMaxPacket) return NULL;
    CMBlockBufferRef block = NULL;
    if (CMBlockBufferCreateWithMemoryBlock(kCFAllocatorDefault, NULL, size, kCFAllocatorDefault,
                                          NULL, 0, size, 0, &block) != noErr) return NULL;
    if (CMBlockBufferReplaceDataBytes(data, block, 0, size) != noErr) {
        CFRelease(block);
        return NULL;
    }
    return block;
}

static void SLFreePacketBlock(void *context, void *memory, size_t size) {
    (void)memory;
    (void)size;
    AVBufferRef *buffer = context;
    av_buffer_unref(&buffer);
}

static CMBlockBufferRef SLPacketBlock(const AVPacket *packet, BOOL *borrowed) CF_RETURNS_RETAINED {
    *borrowed = NO;
    if (packet->size <= 0 || (size_t)packet->size > SLMaxPacket) return NULL;
    if (packet->buf && SLPacketFitsStorage(packet->data, packet->size, packet->buf->data, packet->buf->size)) {
        AVBufferRef *owner = av_buffer_ref(packet->buf);
        if (!owner) return NULL;
        CMBlockBufferCustomBlockSource source = {kCMBlockBufferCustomBlockSourceVersion, NULL, SLFreePacketBlock, owner};
        CMBlockBufferRef block = NULL;
        OSStatus status = CMBlockBufferCreateWithMemoryBlock(kCFAllocatorDefault, packet->data,
            packet->size, NULL, &source, 0, packet->size, 0, &block);
        if (status == noErr) {
            *borrowed = YES;
            return block;
        }
        av_buffer_unref(&owner);
    }
    return SLBlock(packet->data, packet->size);
}

@interface SLNativeMKV () {
    atomic_bool cancelled;
    atomic_llong deadline;
    AVFormatContext *input;
    AVIOContext *nativeIO;
    uint8_t *audioScratch;
    AVCodecContext *audioCodec;
    SwrContext *converter;
    AVPacket *packet;
    AVFrame *pcm;
    CMVideoFormatDescriptionRef videoFormat;
    CMAudioFormatDescriptionRef audioFormat;
    int videoIndex, audioIndex, outputRate;
    int64_t origin;
    atomic_llong finalTimestamp;
    double target, lastEnd;
    BOOL paused, eof, haveVideo, haveAudio, measure, interrupted;
    int subtitleIndex;
    double subtitleDelay, rendererRecoveryAt;
    id captionObserver;
    NSMutableArray<NSArray *> *cues;
    NSString *captionText;
    uint64_t generation;
    id<AVQueuedSampleBufferRendering> blocked;
}
@property(nonatomic,readwrite) AVSampleBufferDisplayLayer *layer;
@property(nonatomic,strong) AVSampleBufferAudioRenderer *audio;
@property(nonatomic,strong) AVSampleBufferRenderSynchronizer *clock;
@property(nonatomic,strong) dispatch_queue_t worker;
@property(atomic,strong) SLNativeRange *range;
@property(atomic,copy) NSString *networkPath;
@property(atomic,copy) NSDictionary *startupStages;
@property(atomic,readwrite,copy) NSArray<NSDictionary *> *audioTracks, *subtitleTracks;
@property(nonatomic,strong) NSMutableArray *notifications;
@property(atomic) NSUInteger interruptions, recoveries, trackChanges, subtitlePackets;
@property(atomic,copy) NSString *lastInterruption;
@property(nonatomic) double openingAt;
@property(atomic,readwrite) double duration;
@property(atomic,readwrite) BOOL primed;
- (int)interrupted;
@property(atomic,readwrite,copy) NSString *failure;
@property(atomic) NSUInteger videoSamples, audioSamples, packets, stalls, videoBytes, borrowedPackets, videoCopiedBytes, audioCopiedBytes, audioConversions;
@property(atomic) double demuxCPUSeconds, videoCPUSeconds, audioCPUSeconds;
@end

static int SLInterrupt(void *opaque) {
    SLNativeMKV *player = (__bridge SLNativeMKV *)opaque;
    return [player interrupted];
}

@implementation SLNativeMKV

- (instancetype)init {
    if (!(self = [super init])) return nil;
    atomic_init(&cancelled, false);
    atomic_init(&deadline, 0);
    atomic_init(&finalTimestamp, 0);
    measure = [NSUserDefaults.standardUserDefaults boolForKey:@"labProfileThreads"];
    _worker = dispatch_queue_create("org.stremiolab.compressed-mkv", DISPATCH_QUEUE_SERIAL);
    _clock = [AVSampleBufferRenderSynchronizer new];
    _audio = [AVSampleBufferAudioRenderer new];
    _layer = [AVSampleBufferDisplayLayer layer];
    _layer.videoGravity = AVLayerVideoGravityResizeAspect;
    [_clock addRenderer:_audio];
    [_clock addRenderer:_layer];
    subtitleIndex = -1;
    cues = [NSMutableArray array];
    _notifications = [NSMutableArray array];
    [self observeLifecycle];
    return self;
}

- (int)interrupted {
    long long until = atomic_load(&deadline);
    return atomic_load(&cancelled) || (until && av_gettime_relative() >= until);
}

- (void)stage:(NSString *)key {
    if (self.startupStages[key]) return;
    NSMutableDictionary *stages = [self.startupStages mutableCopy] ?: [NSMutableDictionary dictionary];
    stages[key] = @((NSProcessInfo.processInfo.systemUptime - self.openingAt) * 1000);
    self.startupStages = stages;
}

- (double)time { return CMTimeGetSeconds(self.clock.currentTime); }

- (NSDictionary *)metrics {
    NSMutableDictionary *metrics = [@{@"compressedSamplesSubmitted":@(self.videoSamples),
        @"pcmBuffersSubmitted":@(self.audioSamples), @"demuxPackets":@(self.packets),
        @"rendererFlowControlWaits":@(self.stalls), @"compressedBytesSubmitted":@(self.videoBytes),
        @"compressedBytesCopied":@(self.videoCopiedBytes), @"packetBackedVideoSamples":@(self.borrowedPackets),
        @"audioPCMBytesCopied":@(self.audioCopiedBytes), @"audioConversions":@(self.audioConversions),
        @"startupStagesMs":self.startupStages ?: @{}, @"networkPath":self.networkPath ?: @"Unavailable",
        @"videoFormatDescriptions":@(self.videoSamples ? 1 : 0),
        @"audioTrackChanges":@(self.trackChanges), @"embeddedTextPackets":@(self.subtitlePackets),
        @"interruptionCount":@(self.interruptions), @"rendererRecoveryAttempts":@(self.recoveries)} mutableCopy];
    if (self.lastInterruption) metrics[@"lastInterruption"] = self.lastInterruption;
    SLNativeRange *range = self.range;
    if (range) @synchronized (range) {
        metrics[@"nativeRangeRequests"] = @(range.requests);
        metrics[@"nativeRangeRetries"] = @(range.retries);
        metrics[@"nativeRangeBytes"] = @(range.receivedBytes);
        metrics[@"nativeRangePeakBytes"] = @(range.peakBytes);
        metrics[@"nativeRangeMaxRequestBytes"] = @(range.maxRequestedBytes);
        metrics[@"nativeRangeRequestSeconds"] = @(range.requestSeconds);
        metrics[@"nativeRangeStarvationWaits"] = @(range.starvationWaits);
        metrics[@"nativeRangeStarvationSeconds"] = @(range.starvationSeconds);
        if (range.firstBytesAt) metrics[@"nativeFirstBytesMs"] = @((range.firstBytesAt - self.openingAt) * 1000);
    }
    if (measure) {
        metrics[@"demuxCallerCPUSeconds"] = @(self.demuxCPUSeconds);
        metrics[@"sampleSubmitterCPUSeconds"] = @(self.videoCPUSeconds);
        metrics[@"audioCallerCPUSeconds"] = @(self.audioCPUSeconds);
    }
    return metrics;
}

- (void)fail:(NSString *)reason {
    if (atomic_load(&cancelled)) return;
    self.failure = reason;
    [blocked stopRequestingMediaData];
    blocked = nil;
    self.clock.rate = 0;
}

- (void)publishTracks {
    NSMutableArray *audio = [NSMutableArray array], *subtitles = [NSMutableArray array];
    for (unsigned i = 0; i < input->nb_streams; i++) {
        AVStream *stream = input->streams[i];
        AVCodecParameters *codec = stream->codecpar;
        BOOL audioTrack = codec->codec_type == AVMEDIA_TYPE_AUDIO &&
            (codec->codec_id == AV_CODEC_ID_AC3 || codec->codec_id == AV_CODEC_ID_AAC) &&
            codec->sample_rate >= 8000 && codec->sample_rate <= 96000;
        BOOL textTrack = codec->codec_type == AVMEDIA_TYPE_SUBTITLE &&
            (codec->codec_id == AV_CODEC_ID_SUBRIP || codec->codec_id == AV_CODEC_ID_TEXT);
        if (!audioTrack && !textTrack) continue;
        AVDictionaryEntry *label = av_dict_get(stream->metadata, "title", NULL, 0);
        if (!label) label = av_dict_get(stream->metadata, "language", NULL, 0);
        NSString *name = label ? [NSString stringWithUTF8String:label->value] : nil;
        NSMutableArray *tracks = audioTrack ? audio : subtitles;
        [tracks addObject:@{@"id":@(i), @"selected":@((int)i == (audioTrack ? audioIndex : subtitleIndex)),
            @"name":name.length ? name : [NSString stringWithFormat:@"%@ %lu", audioTrack ? @"Audio" : @"Subtitle",
                (unsigned long)tracks.count + 1]}];
    }
    self.audioTracks = audio;
    self.subtitleTracks = subtitles;
}

- (BOOL)configureAudio:(int)index {
    AVStream *stream = input->streams[index];
    AVCodecParameters *audio = stream->codecpar;
    const AVCodec *decoder = avcodec_find_decoder(audio->codec_id);
    if (!decoder) return NO;
    AVCodecContext *next = avcodec_alloc_context3(decoder);
    SwrContext *resampler = NULL;
    CMAudioFormatDescriptionRef format = NULL;
    BOOL success = NO;
    if (!next || avcodec_parameters_to_context(next, audio) < 0) goto done;
    next->pkt_timebase = stream->time_base;
    if (avcodec_open2(next, decoder, NULL) < 0) goto done;
    if (!audioScratch) audioScratch = av_malloc(32768 * 4);
    if (!audioScratch) goto done;
    AudioStreamBasicDescription asbd = {
        .mSampleRate = audio->sample_rate, .mFormatID = kAudioFormatLinearPCM,
        .mFormatFlags = kAudioFormatFlagIsSignedInteger | kAudioFormatFlagIsPacked,
        .mBytesPerPacket = 4, .mFramesPerPacket = 1, .mBytesPerFrame = 4,
        .mChannelsPerFrame = 2, .mBitsPerChannel = 16
    };
    if (CMAudioFormatDescriptionCreate(kCFAllocatorDefault, &asbd, 0, NULL, 0, NULL, NULL, &format) != noErr) goto done;
    AVChannelLayout stereo = AV_CHANNEL_LAYOUT_STEREO;
    if (swr_alloc_set_opts2(&resampler, &stereo, AV_SAMPLE_FMT_S16, audio->sample_rate,
                           &next->ch_layout, next->sample_fmt, next->sample_rate, 0, NULL) < 0 ||
        swr_init(resampler) < 0) goto done;
    avcodec_free_context(&audioCodec);
    swr_free(&converter);
    if (audioFormat) CFRelease(audioFormat);
    audioCodec = next;
    converter = resampler;
    audioFormat = format;
    outputRate = audio->sample_rate;
    audioIndex = index;
    success = YES;
done:
    if (!success) {
        avcodec_free_context(&next);
        swr_free(&resampler);
        if (format) CFRelease(format);
    }
    return success;
}

- (BOOL)configure {
    if (!input->iformat || strcmp(input->iformat->name, "matroska,webm")) return NO;
    videoIndex = av_find_best_stream(input, AVMEDIA_TYPE_VIDEO, -1, -1, NULL, 0);
    audioIndex = av_find_best_stream(input, AVMEDIA_TYPE_AUDIO, -1, videoIndex, NULL, 0);
    if (videoIndex < 0 || audioIndex < 0) return NO;
    AVCodecParameters *video = input->streams[videoIndex]->codecpar;
    AVCodecParameters *audio = input->streams[audioIndex]->codecpar;
    if (video->codec_id != AV_CODEC_ID_H264 || video->extradata_size < 7 ||
        video->extradata_size > 65536 || video->extradata[0] != 1 ||
        video->width <= 0 || video->height <= 0 || video->width > 1920 || video->height > 1088 ||
        (audio->codec_id != AV_CODEC_ID_AC3 && audio->codec_id != AV_CODEC_ID_AAC) ||
        audio->sample_rate < 8000 || audio->sample_rate > 96000) return NO;
    NSData *avc = [NSData dataWithBytes:video->extradata length:video->extradata_size];
    NSMutableDictionary *extensions = [@{(__bridge NSString *)kCMFormatDescriptionExtension_SampleDescriptionExtensionAtoms:@{@"avcC":avc}} mutableCopy];
    AVRational aspect = video->sample_aspect_ratio;
    if (aspect.num > 0 && aspect.den > 0) {
        extensions[(__bridge NSString *)kCMFormatDescriptionExtension_PixelAspectRatio] = @{
            (__bridge NSString *)kCMFormatDescriptionKey_PixelAspectRatioHorizontalSpacing:@(aspect.num),
            (__bridge NSString *)kCMFormatDescriptionKey_PixelAspectRatioVerticalSpacing:@(aspect.den)};
    }
    if (video->color_primaries == AVCOL_PRI_BT709)
        extensions[(__bridge NSString *)kCMFormatDescriptionExtension_ColorPrimaries] = (__bridge NSString *)kCMFormatDescriptionColorPrimaries_ITU_R_709_2;
    if (video->color_trc == AVCOL_TRC_BT709)
        extensions[(__bridge NSString *)kCMFormatDescriptionExtension_TransferFunction] = (__bridge NSString *)kCMFormatDescriptionTransferFunction_ITU_R_709_2;
    if (video->color_space == AVCOL_SPC_BT709)
        extensions[(__bridge NSString *)kCMFormatDescriptionExtension_YCbCrMatrix] = (__bridge NSString *)kCMFormatDescriptionYCbCrMatrix_ITU_R_709_2;
    if (video->color_range != AVCOL_RANGE_UNSPECIFIED)
        extensions[(__bridge NSString *)kCMFormatDescriptionExtension_FullRangeVideo] = @(video->color_range == AVCOL_RANGE_JPEG);
    if (CMVideoFormatDescriptionCreate(kCFAllocatorDefault, kCMVideoCodecType_H264, video->width, video->height,
                                       (__bridge CFDictionaryRef)extensions, &videoFormat) != noErr) return NO;

    if (![self configureAudio:audioIndex]) return NO;
    [self publishTracks];
    packet = av_packet_alloc();
    pcm = av_frame_alloc();
    origin = input->start_time == AV_NOPTS_VALUE ? 0 : input->start_time;
    if (origin < -INT64_C(100000000000000) || origin > INT64_C(100000000000000)) return NO;
    self.duration = input->duration > 0 ? input->duration / (double)AV_TIME_BASE : 0;
    return packet && pcm;
}

- (void)open:(NSURL *)url offset:(double)offset {
    dispatch_async(self.worker, ^{
        if (atomic_load(&self->cancelled)) return;
        self.openingAt = NSProcessInfo.processInfo.systemUptime;
        self.networkPath = url.isFileURL ? @"Local file" : @"FFmpeg HTTPS AVIO";
        self->input = avformat_alloc_context();
        if (!self->input) { [self fail:@"Demux allocation failed"]; return; }
        self->input->interrupt_callback = (AVIOInterruptCB){SLInterrupt, (__bridge void *)self};
        AVDictionary *options = NULL;
        av_dict_set(&options, "protocol_whitelist", url.isFileURL ? "file" : "https,tls,tcp", 0);
        av_dict_set(&options, "tls_verify", "1", 0);
        NSString *roots = [NSBundle.mainBundle pathForResource:@"media-roots" ofType:@"pem" inDirectory:@"Licenses"];
        if (roots) av_dict_set(&options, "ca_file", roots.fileSystemRepresentation, 0);
        av_dict_set(&options, "rw_timeout", "10000000", 0);
        atomic_store(&self->deadline, av_gettime_relative() + 12000000);
        const char *source = url.isFileURL ? url.fileSystemRepresentation : url.absoluteString.UTF8String;
        if (!url.isFileURL && [NSUserDefaults.standardUserDefaults boolForKey:@"labNativeMKVNetwork"]) {
            if (![url.scheme.lowercaseString isEqual:@"https"]) {
                av_dict_free(&options);
                [self fail:@"Native range input requires HTTPS"];
                return;
            }
            self.networkPath = [NSUserDefaults.standardUserDefaults boolForKey:@"labLegacyMKVRanges"] ?
                @"NSURLSession 256 KiB comparison" : @"NSURLSession adaptive HTTPS ranges";
            self.range = [[SLNativeRange alloc] initWithURL:url];
            uint8_t *buffer = av_malloc(32768);
            if (buffer) self->nativeIO = avio_alloc_context(buffer, 32768, 0,
                (__bridge void *)self.range, SLRangeRead, NULL, SLRangeSeek);
            if (!self->nativeIO) {
                av_free(buffer);
                av_dict_free(&options);
                [self fail:@"Native range input could not allocate its AVIO buffer"];
                return;
            }
            self->input->pb = self->nativeIO;
            self->input->flags |= AVFMT_FLAG_CUSTOM_IO;
        }
        const AVInputFormat *matroska = av_find_input_format("matroska");
        int status = matroska ? avformat_open_input(&self->input, source, matroska, &options) : AVERROR_DEMUXER_NOT_FOUND;
        av_dict_free(&options);
        if (status >= 0) {
            [self stage:@"containerOpened"];
            status = avformat_find_stream_info(self->input, NULL);
            if (status >= 0) [self stage:@"streamDiscoveryComplete"];
        }
        atomic_store(&self->deadline, 0);
        if (status < 0 || ![self configure]) {
            [self fail:@"Experimental MKV requires AVC H.264 up to 1080p and an AAC or AC3 audio track"];
            return;
        }
        [self stage:@"codecConfigurationComplete"];
        if (offset > 0 && ![self resetTo:offset]) { [self fail:@"Experimental MKV could not restore the saved position"]; return; }
        [self pump];
    });
}

- (BOOL)sendVideo {
    AVStream *stream = input->streams[videoIndex];
    CMTime pts = SLTimestamp(packet->pts, stream->time_base, origin);
    CMTime dts = SLTimestamp(packet->dts, stream->time_base, origin);
    if (!CMTIME_IS_NUMERIC(pts) || packet->size <= 0) return NO;
    BOOL borrowed = NO;
    CMBlockBufferRef block = SLPacketBlock(packet, &borrowed);
    if (!block) return NO;
    CMTime duration = packet->duration > 0 ? SLTimestamp(packet->duration, stream->time_base, 0) : kCMTimeInvalid;
    CMSampleTimingInfo timing = {duration, pts, dts};
    CMSampleBufferRef sample = NULL;
    size_t bytes = packet->size;
    OSStatus status = CMSampleBufferCreateReady(kCFAllocatorDefault, block, videoFormat, 1, 1, &timing, 1, &bytes, &sample);
    CFRelease(block);
    if (status != noErr) return NO;
    CFArrayRef attachments = CMSampleBufferGetSampleAttachmentsArray(sample, true);
    if (attachments && CFArrayGetCount(attachments)) {
        CFMutableDictionaryRef flags = (CFMutableDictionaryRef)CFArrayGetValueAtIndex(attachments, 0);
        if (!(packet->flags & AV_PKT_FLAG_KEY)) CFDictionarySetValue(flags, kCMSampleAttachmentKey_NotSync, kCFBooleanTrue);
        if (CMTimeGetSeconds(pts) < target) CFDictionarySetValue(flags, kCMSampleAttachmentKey_DoNotDisplay, kCFBooleanTrue);
    }
    [self.layer enqueueSampleBuffer:sample];
    CFRelease(sample);
    self.videoSamples++;
    self.videoBytes += bytes;
    if (borrowed) self.borrowedPackets++;
    else self.videoCopiedBytes += bytes;
    if (self.videoSamples == 1) [self stage:@"firstVideoSubmitted"];
    double end = CMTimeGetSeconds(pts) + (CMTIME_IS_NUMERIC(duration) ? CMTimeGetSeconds(duration) : 0);
    lastEnd = MAX(lastEnd, end);
    if (CMTimeGetSeconds(pts) >= target) haveVideo = YES;
    return YES;
}

- (BOOL)sendAudio {
    if (avcodec_send_packet(audioCodec, packet) < 0) return NO;
    for (;;) {
        int result = avcodec_receive_frame(audioCodec, pcm);
        if (result == AVERROR(EAGAIN) || result == AVERROR_EOF) return YES;
        if (result < 0) return NO;
        CMTime pts = SLTimestamp(pcm->best_effort_timestamp, input->streams[audioIndex]->time_base, origin);
        if (!CMTIME_IS_NUMERIC(pts) || pcm->sample_rate != outputRate ||
            pcm->format != audioCodec->sample_fmt || av_channel_layout_compare(&pcm->ch_layout, &audioCodec->ch_layout)) {
            av_frame_unref(pcm);
            return NO;
        }
        const uint8_t *samples = pcm->data[0];
        int count = pcm->nb_samples;
        const AVChannelLayout stereo = AV_CHANNEL_LAYOUT_STEREO;
        if (pcm->format != AV_SAMPLE_FMT_S16 || av_channel_layout_compare(&pcm->ch_layout, &stereo)) {
            int capacity = swr_get_out_samples(converter, pcm->nb_samples);
            if (capacity <= 0 || capacity > 32768) { av_frame_unref(pcm); return NO; }
            uint8_t *plane = audioScratch;
            count = swr_convert(converter, &plane, capacity, (const uint8_t **)pcm->extended_data, pcm->nb_samples);
            samples = audioScratch;
            self.audioConversions++;
        }
        if (count < 0 || count > 32768) { av_frame_unref(pcm); return NO; }
        double start = CMTimeGetSeconds(pts);
        double trim = ceil((target - start) * outputRate);
        if (trim >= count || !count) { av_frame_unref(pcm); continue; }
        int skip = trim > 0 ? (int)trim : 0;
        pts = CMTimeAdd(pts, CMTimeMake(skip, outputRate));
        count -= skip;
        CMBlockBufferRef block = samples ? SLBlock(samples + skip * 4, count * 4) : NULL;
        av_frame_unref(pcm);
        if (!block) return NO;
        CMSampleTimingInfo timing = {CMTimeMake(1, outputRate), pts, kCMTimeInvalid};
        size_t bytesPerFrame = 4;
        CMSampleBufferRef sample = NULL;
        OSStatus status = CMSampleBufferCreateReady(kCFAllocatorDefault, block, audioFormat, count, 1, &timing, 1, &bytesPerFrame, &sample);
        CFRelease(block);
        if (status != noErr) return NO;
        [self.audio enqueueSampleBuffer:sample];
        CFRelease(sample);
        self.audioSamples++;
        self.audioCopiedBytes += (NSUInteger)count * 4;
        if (self.audioSamples == 1) [self stage:@"firstAudioSubmitted"];
        haveAudio = YES;
        lastEnd = MAX(lastEnd, CMTimeGetSeconds(pts) + count / (double)outputRate);
    }
}

- (void)emitCaption:(NSString *)text {
    if ([captionText isEqual:text]) return;
    captionText = text;
    __weak SLNativeMKV *weakSelf = self;
    dispatch_async(dispatch_get_main_queue(), ^{
        SLNativeMKV *player = weakSelf;
        if (player.captionChanged) player.captionChanged(text);
    });
}

- (void)updateEmbeddedCaption {
    if (captionObserver) {
        [self.clock removeTimeObserver:captionObserver];
        captionObserver = nil;
    }
    double now = self.primed ? self.time : target;
    if (!isfinite(now)) now = target;
    NSMutableArray *lines = [NSMutableArray array];
    double boundary = INFINITY;
    for (NSArray *cue in [cues copy]) {
        double begin = [cue[0] doubleValue] + subtitleDelay, end = [cue[1] doubleValue] + subtitleDelay;
        if (end <= now - 30) [cues removeObject:cue];
        if (end <= now) continue;
        if (begin <= now) {
            [lines addObject:cue[2]];
            boundary = MIN(boundary, end);
        } else boundary = MIN(boundary, begin);
    }
    [self emitCaption:[lines componentsJoinedByString:@"\n"]];
    if (!isfinite(boundary)) return;
    uint64_t token = generation;
    __weak SLNativeMKV *weakSelf = self;
    captionObserver = [self.clock addBoundaryTimeObserverForTimes:@[[NSValue valueWithCMTime:CMTimeMakeWithSeconds(boundary, AV_TIME_BASE)]]
        queue:self.worker usingBlock:^{
        SLNativeMKV *player = weakSelf;
        if (player && player->generation == token && !atomic_load(&player->cancelled)) [player updateEmbeddedCaption];
    }];
}

- (void)saveSubtitlePacket {
    if (packet->size <= 0 || packet->size > 16384 || packet->duration <= 0) return;
    AVRational base = input->streams[subtitleIndex]->time_base;
    double start = CMTimeGetSeconds(SLTimestamp(packet->pts, base, origin));
    double duration = CMTimeGetSeconds(SLTimestamp(packet->duration, base, 0));
    if (!isfinite(start) || !isfinite(duration) || duration <= 0 || duration > 120) return;
    NSString *text = [[NSString alloc] initWithBytes:packet->data length:packet->size encoding:NSUTF8StringEncoding];
    if (!text.length || cues.count >= 128) return;
    [cues addObject:@[@(start), @(start + duration), text]];
    self.subtitlePackets++;
    [self updateEmbeddedCaption];
}

- (BOOL)containsTrack:(NSArray<NSDictionary *> *)tracks index:(NSInteger)index {
    for (NSDictionary *track in tracks)
        if ([track[@"id"] integerValue] == index) return YES;
    return NO;
}

- (void)selectAudio:(NSInteger)index {
    dispatch_async(self.worker, ^{
        if (!self.primed || index == self->audioIndex || ![self containsTrack:self.audioTracks index:index]) return;
        double position = self.time;
        if (![self resetTo:position]) return;
        if (![self configureAudio:(int)index]) {
            [self pump];
            return;
        }
        self.trackChanges++;
        [self publishTracks];
        [self pump];
    });
}

- (void)selectSubtitle:(NSInteger)index {
    dispatch_async(self.worker, ^{
        if (!self.primed || index == self->subtitleIndex ||
            (index != -1 && ![self containsTrack:self.subtitleTracks index:index])) return;
        if (index == -1) {
            self->subtitleIndex = -1;
            [self->cues removeAllObjects];
            [self updateEmbeddedCaption];
        } else {
            if (![self resetTo:self.time]) return;
            self->subtitleIndex = (int)index;
            [self pump];
        }
        [self publishTracks];
    });
}

- (void)setSubtitleDelay:(double)delay {
    if (!isfinite(delay)) return;
    dispatch_async(self.worker, ^{
        self->subtitleDelay = MAX(-15, MIN(15, delay));
        if (self->subtitleIndex >= 0) [self updateEmbeddedCaption];
    });
}

- (void)observeLifecycle {
    NSNotificationCenter *center = NSNotificationCenter.defaultCenter;
    __weak SLNativeMKV *weakSelf = self;
    id observer = [center addObserverForName:AVAudioSessionInterruptionNotification object:AVAudioSession.sharedInstance
        queue:NSOperationQueue.mainQueue usingBlock:^(NSNotification *note) {
            SLNativeMKV *player = weakSelf;
            if (!player) return;
            BOOL began = [note.userInfo[AVAudioSessionInterruptionTypeKey] integerValue] == AVAudioSessionInterruptionTypeBegan;
            BOOL allowed = ([note.userInfo[AVAudioSessionInterruptionOptionKey] integerValue] & AVAudioSessionInterruptionOptionShouldResume) != 0;
            if (!began && allowed) [AVAudioSession.sharedInstance setActive:YES error:NULL];
            dispatch_async(player.worker, ^{
                if (atomic_load(&player->cancelled)) return;
                if (began) {
                    player->interrupted = YES;
                    player.interruptions++;
                    player.lastInterruption = @"Audio session interruption";
                    player.clock.rate = 0;
                } else if (allowed && player->interrupted) {
                    player->interrupted = NO;
                    [player recoverRendererIfNeeded];
                    if (!player.failure && player.primed && !player->paused) player.clock.rate = 1;
                    if (!player->blocked) [player pump];
                }
            });
        }];
    [self.notifications addObject:observer];
    observer = [center addObserverForName:AVSampleBufferDisplayLayerFailedToDecodeNotification object:self.layer
        queue:NSOperationQueue.mainQueue usingBlock:^(NSNotification *note) {
            SLNativeMKV *player = weakSelf;
            if (!player) return;
            dispatch_async(player.worker, ^{
                if (atomic_load(&player->cancelled) || player->interrupted) return;
                if ([player recoverRendererIfNeeded]) [player pump];
            });
        }];
    [self.notifications addObject:observer];
}

- (BOOL)recoverRendererIfNeeded {
    if (self.layer.status != AVQueuedSampleBufferRenderingStatusFailed &&
        self.audio.status != AVQueuedSampleBufferRenderingStatusFailed) return NO;
    double now = NSProcessInfo.processInfo.systemUptime;
    double position = self.time;
    if (self.primed && (!rendererRecoveryAt || now - rendererRecoveryAt > 20) && isfinite(position) && position >= 0) {
        rendererRecoveryAt = now;
        self.recoveries++;
        self.lastInterruption = @"Sample renderer rejected queued data";
        if ([self resetTo:position]) return YES;
    }
    [self fail:@"Apple sample renderer rejected this stream"];
    return NO;
}

- (void)watch:(id<AVQueuedSampleBufferRendering>)renderer {
    blocked = renderer;
    uint64_t token = generation;
    __weak SLNativeMKV *weakSelf = self;
    __weak id<AVQueuedSampleBufferRendering> weakRenderer = renderer;
    [renderer requestMediaDataWhenReadyOnQueue:self.worker usingBlock:^{
        SLNativeMKV *player = weakSelf;
        if (!player || player->generation != token || player->blocked != weakRenderer) return;
        [player->blocked stopRequestingMediaData];
        player->blocked = nil;
        [player pump];
    }];
}

- (void)pump {
    if (!input || !packet || eof || interrupted || self.failure || atomic_load(&cancelled)) return;
    for (unsigned i = 0; i < 64 && !atomic_load(&cancelled); i++) {
        if (self.layer.status == AVQueuedSampleBufferRenderingStatusFailed ||
            self.audio.status == AVQueuedSampleBufferRenderingStatusFailed) {
            if ([self recoverRendererIfNeeded]) [self pump];
            return;
        }
        if (!packet->buf) {
            atomic_store(&deadline, av_gettime_relative() + 10000000);
            double started = measure ? SLThreadSeconds() : 0;
            int status = av_read_frame(input, packet);
            if (started > 0) self.demuxCPUSeconds += MAX(0, SLThreadSeconds() - started);
            atomic_store(&deadline, 0);
            if (status == AVERROR_EOF) {
                eof = YES;
                atomic_store(&finalTimestamp, (long long)(lastEnd * AV_TIME_BASE));
                if (!self.primed) [self fail:@"MKV ended before both tracks could start"];
                return;
            }
            if (status < 0) { [self fail:@"MKV input stopped before end of stream"]; return; }
            self.packets++;
        }
        if (packet->stream_index == subtitleIndex) {
            [self saveSubtitlePacket];
            av_packet_unref(packet);
            continue;
        }
        BOOL video = packet->stream_index == videoIndex;
        if (!video && packet->stream_index != audioIndex) { av_packet_unref(packet); continue; }
        id<AVQueuedSampleBufferRendering> renderer = video ? self.layer : self.audio;
        if (!renderer.readyForMoreMediaData) {
            if (!self.primed) { [self fail:@"MKV tracks exceed the native preroll window"]; return; }
            self.stalls++;
            [self watch:renderer];
            return;
        }
        double started = measure ? SLThreadSeconds() : 0;
        BOOL ok = video ? [self sendVideo] : [self sendAudio];
        if (started > 0) {
            double elapsed = MAX(0, SLThreadSeconds() - started);
            if (video) self.videoCPUSeconds += elapsed;
            else self.audioCPUSeconds += elapsed;
        }
        av_packet_unref(packet);
        if (!ok) { [self fail:@"Experimental MKV rejected a media sample"]; return; }
        if (!self.primed && haveVideo && haveAudio) {
            self.primed = YES;
            [self stage:@"synchronizerStarted"];
            [self.clock setRate:paused ? 0 : 1 time:CMTimeMakeWithSeconds(target, AV_TIME_BASE)];
        }
    }
    uint64_t token = generation;
    dispatch_async(self.worker, ^{ if (self->generation == token) [self pump]; });
}

- (BOOL)resetTo:(double)time {
    if (!isfinite(time) || time < 0 || time > 8640000) return NO;
    atomic_store(&deadline, av_gettime_relative() + 10000000);
    int64_t ts = av_rescale_q((int64_t)(time * AV_TIME_BASE) + origin, AV_TIME_BASE_Q,
                              input->streams[videoIndex]->time_base);
    int status = av_seek_frame(input, videoIndex, ts, AVSEEK_FLAG_BACKWARD);
    atomic_store(&deadline, 0);
    if (status < 0) return NO;
    ++generation;
    [blocked stopRequestingMediaData];
    blocked = nil;
    self.primed = NO;
    haveAudio = haveVideo = eof = NO;
    [cues removeAllObjects];
    [self updateEmbeddedCaption];
    atomic_store(&finalTimestamp, 0);
    lastEnd = target = time;
    [self.clock setRate:0 time:CMTimeMakeWithSeconds(time, AV_TIME_BASE)];
    [self.layer flushAndRemoveImage];
    [self.audio flush];
    av_packet_unref(packet);
    avcodec_flush_buffers(audioCodec);
    swr_close(converter);
    return swr_init(converter) >= 0;
}

- (void)seek:(double)time completion:(void (^)(BOOL))completion {
    dispatch_async(self.worker, ^{
        BOOL success = !atomic_load(&self->cancelled) && self->input && [self resetTo:time];
        if (success) [self pump];
        dispatch_async(dispatch_get_main_queue(), ^{ completion(success && !self.failure); });
    });
}

- (void)setPaused:(BOOL)shouldPause {
    dispatch_async(self.worker, ^{
        self->paused = shouldPause;
        if (!shouldPause && self->interrupted) {
            self->interrupted = NO;
            [self recoverRendererIfNeeded];
            if (!self->blocked) [self pump];
        }
        self.clock.rate = !shouldPause && !self->interrupted && self.primed && !self.failure ? 1 : 0;
    });
}

- (BOOL)ended {
    long long end = atomic_load(&finalTimestamp);
    return self.primed && end > 0 && self.time >= end / (double)AV_TIME_BASE;
}

- (void)close {
    atomic_store(&cancelled, true);
    [self.range close];
    for (id observer in self.notifications) [NSNotificationCenter.defaultCenter removeObserver:observer];
    [self.notifications removeAllObjects];
    self.captionChanged = nil;
    self.clock.rate = 0;
    dispatch_async(self.worker, ^{
        ++self->generation;
        if (self->captionObserver) [self.clock removeTimeObserver:self->captionObserver];
        self->captionObserver = nil;
        [self->blocked stopRequestingMediaData];
        self->blocked = nil;
        [self.audio flush];
        [self.layer flushAndRemoveImage];
        av_packet_free(&self->packet);
        av_frame_free(&self->pcm);
        avcodec_free_context(&self->audioCodec);
        swr_free(&self->converter);
        avformat_close_input(&self->input);
        if (self->nativeIO) {
            av_freep(&self->nativeIO->buffer);
            avio_context_free(&self->nativeIO);
        }
        [self.range close];
        av_freep(&self->audioScratch);
        if (self->audioFormat) { CFRelease(self->audioFormat); self->audioFormat = NULL; }
        if (self->videoFormat) { CFRelease(self->videoFormat); self->videoFormat = NULL; }
        // Release the final worker retain on the UI queue after layer detachment.
        dispatch_async(dispatch_get_main_queue(), ^{ (void)self.layer; });
    });
}
@end

__attribute__((visibility("default"))) SLNativeMKV *SLCreateNativeMKV(void) { return [SLNativeMKV new]; }
