#import "SLAudioSampler.h"
#import <MediaToolbox/MediaToolbox.h>
#import <stdatomic.h>
#import <math.h>

enum { SLSampleBins = 200 };

typedef struct {
    AudioStreamBasicDescription format;
    _Atomic unsigned bins;
    unsigned frames;
    double energy;
    double start;
    double levels[SLSampleBins];
} SLSampleState;

static void SLTapInit(MTAudioProcessingTapRef tap, void *info, void **storage) {
    *storage = info;
}

static void SLTapFinalize(MTAudioProcessingTapRef tap) {
    free(MTAudioProcessingTapGetStorage(tap));
}

static void SLTapPrepare(MTAudioProcessingTapRef tap, CMItemCount maxFrames,
                         const AudioStreamBasicDescription *format) {
    SLSampleState *state = MTAudioProcessingTapGetStorage(tap);
    state->format = *format;
}

static void SLTapProcess(MTAudioProcessingTapRef tap, CMItemCount frames,
                         MTAudioProcessingTapFlags flags, AudioBufferList *buffers,
                         CMItemCount *received, MTAudioProcessingTapFlags *outputFlags) {
    CMTimeRange range;
    if (MTAudioProcessingTapGetSourceAudio(tap, frames, buffers, outputFlags, &range, received) != noErr)
        return;
    SLSampleState *state = MTAudioProcessingTapGetStorage(tap);
    unsigned bins = atomic_load_explicit(&state->bins, memory_order_relaxed);
    if (bins >= SLSampleBins || !*received || !buffers->mNumberBuffers) return;
    AudioStreamBasicDescription format = state->format;
    // Prefer the centre channel for surround dialogue. Otherwise sample stereo or mono.
    BOOL planar = (format.mFormatFlags & kAudioFormatFlagIsNonInterleaved) != 0;
    unsigned center = format.mChannelsPerFrame >= 3 ? 2 : 0;
    unsigned bufferIndex = planar && center < buffers->mNumberBuffers ? center : 0;
    AudioBuffer buffer = buffers->mBuffers[bufferIndex];
    BOOL floats = format.mBitsPerChannel == 32 && (format.mFormatFlags & kAudioFormatFlagIsFloat);
    BOOL ints = format.mBitsPerChannel == 16 && (format.mFormatFlags & kAudioFormatFlagIsSignedInteger);
    if (format.mFormatID != kAudioFormatLinearPCM || (!floats && !ints) || !buffer.mData ||
        !buffer.mNumberChannels || format.mSampleRate < 1000) return;
    unsigned binFrames = (unsigned)(format.mSampleRate / 10);
    unsigned channels = buffer.mNumberChannels;
    unsigned samples = buffer.mDataByteSize / (floats ? sizeof(float) : sizeof(int16_t));
    unsigned count = (unsigned)MIN(*received, samples / channels);
    if (bins == 0 && state->frames == 0) {
        double start = CMTimeGetSeconds(range.start);
        if (isfinite(start) && start >= 0) state->start = start;
    }
    for (unsigned frame = 0; frame < count && bins < SLSampleBins; ++frame) {
        unsigned index = frame * channels + (center < channels ? center : 0);
        double value = floats ? ((const float *)buffer.mData)[index] :
                               ((const int16_t *)buffer.mData)[index] / 32768.0;
        state->energy += value * value;
        if (++state->frames == binFrames) {
            state->levels[bins] = sqrt(state->energy / binFrames);
            state->energy = 0;
            state->frames = 0;
            atomic_store_explicit(&state->bins, ++bins, memory_order_release);
        }
    }
}

@interface SLAudioSampler ()
@property(nonatomic,strong) AVPlayerItem *item;
@property(nonatomic,strong) AVAudioMix *priorMix;
@property(nonatomic,strong) id tapObject;
@property(nonatomic,strong) NSTimer *poll;
@property(nonatomic,copy) SLAudioSampleResult result;
@end

@implementation SLAudioSampler
- (void)startWithItem:(AVPlayerItem *)item result:(SLAudioSampleResult)result {
    [self cancel];
    AVAssetTrack *track = nil;
    for (AVPlayerItemTrack *entry in item.tracks) {
        if (entry.isEnabled && [entry.assetTrack.mediaType isEqual:AVMediaTypeAudio]) {
            track = entry.assetTrack;
            break;
        }
    }
    if (!track) {
        result(0,@[]);
        return;
    }

    SLSampleState *state = calloc(1,sizeof(*state));
    if (!state) {
        result(0,@[]);
        return;
    }
    atomic_init(&state->bins,0);
    state->start = CMTimeGetSeconds(item.currentTime);
    MTAudioProcessingTapCallbacks callbacks = {
        .version = kMTAudioProcessingTapCallbacksVersion_0, .clientInfo = state,
        .init = SLTapInit, .finalize = SLTapFinalize, .prepare = SLTapPrepare, .process = SLTapProcess
    };
    MTAudioProcessingTapRef tap = NULL;
    if (MTAudioProcessingTapCreate(kCFAllocatorDefault,&callbacks,kMTAudioProcessingTapCreationFlag_PostEffects,&tap) != noErr) {
        free(state);
        result(0,@[]);
        return;
    }

    self.item = item;
    self.priorMix = item.audioMix;
    self.tapObject = CFBridgingRelease(tap);
    self.result = result;
    AVMutableAudioMixInputParameters *input = [AVMutableAudioMixInputParameters audioMixInputParametersWithTrack:track];
    input.audioTapProcessor = tap;
    AVMutableAudioMix *mix = [AVMutableAudioMix audioMix];
    mix.inputParameters = @[input];
    item.audioMix = mix;

    NSDate *started = [NSDate date];
    __weak SLAudioSampler *weakSelf = self;
    self.poll = [NSTimer scheduledTimerWithTimeInterval:0.4 repeats:YES block:^(NSTimer *timer) {
        SLAudioSampler *self = weakSelf;
        if (!self || self.poll != timer) return;
        unsigned count = atomic_load_explicit(&state->bins,memory_order_acquire);
        if (count < SLSampleBins && -started.timeIntervalSinceNow < 32) return;
        NSMutableArray *levels = [NSMutableArray array];
        if (count >= 140) {
            for (unsigned i = 0; i < count; ++i) [levels addObject:@(state->levels[i])];
        }
        double start = count >= 140 ? state->start : 0;
        SLAudioSampleResult callback = self.result;
        [self cancel];
        callback(start,levels);
    }];
}

- (void)cancel {
    [self.poll invalidate];
    self.poll = nil;
    if (self.tapObject) self.item.audioMix = self.priorMix;
    self.tapObject = nil;
    self.priorMix = nil;
    self.item = nil;
    self.result = nil;
}
@end
