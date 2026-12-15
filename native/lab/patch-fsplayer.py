"""Apply the Lab policy to the pinned FSPlayer source tree."""
from pathlib import Path


def replace(path, old, new):
    source = path.read_text()
    if source.count(old) != 1:
        raise SystemExit(f"FSPlayer patch marker changed: {old[:70]}")
    path.write_text(source.replace(old, new, 1))


decoder = Path("ijkmedia/ijkplayer/ff_ffplay.c")
replace(decoder, "static int hw_decoder_init(", """static enum AVPixelFormat lab_videotoolbox_format(AVCodecContext *ctx,
                                                   const enum AVPixelFormat *formats)
{
    for (; *formats != AV_PIX_FMT_NONE; ++formats)
        if (*formats == AV_PIX_FMT_VIDEOTOOLBOX)
            return *formats;
    return AV_PIX_FMT_NONE;
}

static int hw_decoder_init(""")
replace(decoder, "    ctx->hw_device_ctx = hw_device_ctx;", """    ctx->get_format = lab_videotoolbox_format;
    ctx->hw_device_ctx = hw_device_ctx;""")
replace(decoder, '        if (config && hw_decoder_init(avctx, config) == 0) {\n            ALOGI("try use videotoolbox accel\\n");\n        }',
        '''        if (avctx->codec_id != AV_CODEC_ID_H264 || !config || hw_decoder_init(avctx, config) != 0) {
            ret = AVERROR(ENOTSUP);
            goto fail;
        }''')
replace(decoder, "    if (use_hwaccel) {\n        enum AVHWDeviceType", """    if (avctx->codec_type == AVMEDIA_TYPE_VIDEO && !use_hwaccel) {
        ret = AVERROR(ENOTSUP);
        goto fail;
    }
    if (use_hwaccel) {
        enum AVHWDeviceType""")
replace(decoder, "                            int vdec_type = (frame->format", """#ifdef __APPLE__
                            if (frame->format != AV_PIX_FMT_VIDEOTOOLBOX) {
                                av_frame_unref(frame);
                                ffp_notify_msg2(ffp, FFP_MSG_ERROR, AVERROR(ENOTSUP));
                                status = -1;
                                goto abort_end;
                            }
#endif
                            int vdec_type = (frame->format""")
# Keep the upstream PCM staging for opt-in observation. With observation off,
# skip the staging entirely. Label the observed PCM with the output layout.
replace(decoder, "    //以下计算以 2 bytes（int16_t) 为单位",
        "    if (!ffp->audio_samples_callback) return;\n    //以下计算以 2 bytes（int16_t) 为单位")
replace(decoder, "is->audio_tgt.freq,\n                                        is->audio_src.ch_layout.nb_channels",
        "is->audio_tgt.freq,\n                                        is->audio_tgt.ch_layout.nb_channels")
replace(decoder, "            memcpy(is->sample_array, (int8_t*)is->sample_array + windowSize * i,",
        "            memmove(is->sample_array, (int8_t*)is->sample_array + windowSize * i,")

wrapper = Path("ijkmedia/wrapper/apple/FSPlayer.m")
replace(wrapper, "    _audioSamplesCallback = audioSamplesCallback;",
        "    @synchronized (self) { _audioSamplesCallback = [audioSamplesCallback copy]; }")
replace(wrapper, """    if (mpc.audioSamplesCallback) {
        mpc.audioSamplesCallback(samples, sampleSize, sampleRate, channels);""",
        """    void (^callback)(int16_t *, int, int, int);
    @synchronized (mpc) { callback = mpc.audioSamplesCallback; }
    if (callback) {
        callback(samples, sampleSize, sampleRate, channels);""")

shader = Path("ijkmedia/ijksdl/metal/FSMetalShaders.metal")
source = shader.read_text()
start = source.index("// MARK: - Argument Buffer Fragment Shaders")
end = source.index("// MARK: - Direct Parameter Binding Fragment Shaders")
shader.write_text(source[:start] + source[end:])

textures = Path("ijkmedia/ijksdl/metal/FSMetalTextureUtils.m")
source = textures.read_text()
start = source.index("+ (NSArray<id<MTLTexture>> *)doGenerateTexture:")
code = source[start:]
lock = "CVPixelBufferLockBaseAddress(pixelBuffer, kCVPixelBufferLock_ReadOnly);"
unlock = "CVPixelBufferUnlockBaseAddress(pixelBuffer, kCVPixelBufferLock_ReadOnly);"
if code.count(lock) != 1 or code.count(unlock) != 3:
    raise SystemExit("FSPlayer CVPixelBuffer lock markers changed")
code = code.replace(lock, "BOOL cpuLocked = NO;")
code = code.replace(unlock, f"if (cpuLocked) {unlock}")
code = code.replace("        if (texture == nil) {\n            texture = [self uploadPlane:",
                    f"""        if (texture == nil && !cpuLocked)
            cpuLocked = {lock[:-1]} == kCVReturnSuccess;
        if (texture == nil && cpuLocked) {{
            texture = [self uploadPlane:""")
textures.write_text(source[:start] + code)

# The borrowed attachment is used only for the nil check and works on iOS 12.
metal_view = Path("ijkmedia/ijksdl/metal/FSMetalView.m")
replace(metal_view,
        "CFDictionaryRef cleanAperture = CVBufferCopyAttachment(pixelBuffer, kCVImageBufferCleanApertureKey, NULL);",
        "CFTypeRef cleanAperture = CVBufferGetAttachment(pixelBuffer, kCVImageBufferCleanApertureKey, NULL);")
replace(metal_view, "        } else {\n            CFRelease(cleanAperture);\n        }", "        }")
# The content-source instance is created only inside the existing OS availability guard.
replace(wrapper, "    AVPictureInPictureControllerContentSource *_pipContentSource;",
        "    id _pipContentSource;")

replace(decoder, "    /* open the streams */\n    if (st_index[AVMEDIA_TYPE_AUDIO] >= 0) {",
        """    /* open the streams */
#ifdef __APPLE__
    if (strcmp(ic->iformat->name, "matroska,webm") != 0 ||
        st_index[AVMEDIA_TYPE_VIDEO] < 0 ||
        ic->streams[st_index[AVMEDIA_TYPE_VIDEO]]->codecpar->codec_id != AV_CODEC_ID_H264) {
        last_error = AVERROR(ENOTSUP);
        goto fail;
    }
#endif
    if (st_index[AVMEDIA_TYPE_AUDIO] >= 0) {""")
replace(decoder, """    if (is->show_mode == SHOW_MODE_NONE)
        is->show_mode = ret >= 0 ? SHOW_MODE_VIDEO : SHOW_MODE_RDFT;""", """#ifdef __APPLE__
    if (ret < 0) {
        last_error = ret;
        goto fail;
    }
#endif
    if (is->show_mode == SHOW_MODE_NONE)
        is->show_mode = ret >= 0 ? SHOW_MODE_VIDEO : SHOW_MODE_RDFT;""")

# Build 1 returned from objc_msgSend$preferredDrawableSize at crash offset 0x10c18.
# Older MTKView implements drawableSize and handles autoResizeDrawable during layout.
journal = Path(__file__).with_name("FSStartupJournal.inc").read_text()
journal += Path(__file__).with_name("FSPipelineCounters.inc").read_text()
replace(metal_view, '#import "FSMetalView.h"', '#import "FSMetalView.h"\n' + journal)
replace(metal_view, "@interface FSMetalView ()", """@interface FSMetalView ()
@property(nonatomic) CGSize labLastDrawableSize;
@property(atomic) BOOL labRenderFailed;
@property(nonatomic) BOOL labFirstFrameSubmitted;""")
replace(metal_view, """    [super layoutSubviews];

    if (!CGSizeEqualToSize(self.drawableSize, self.preferredDrawableSize)) {
        [self setNeedsRefreshCurrentPic];
    }
#if !TARGET_OS_TV
    [self updatePictureInPictureLayerFrame];
#endif""", """    if (self.labRenderFailed) return;
    @try {
        [super layoutSubviews];
        CGSize pixels = self.drawableSize;
        if (pixels.width > 0 && pixels.height > 0 && !CGSizeEqualToSize(pixels, self.labLastDrawableSize)) {
            BOOL initial = CGSizeEqualToSize(self.labLastDrawableSize, CGSizeZero);
            self.labLastDrawableSize = pixels;
            if (initial) FSLabStartupStage(@"drawable-layout", NSStringFromCGSize(pixels));
            [self setNeedsRefreshCurrentPic];
        }
#if !TARGET_OS_TV
        if (@available(iOS 15.0, *)) [self updatePictureInPictureLayerFrame];
#endif
    } @catch (NSException *exception) {
        [self labFailRendering:[NSString stringWithFormat:@"Layout %@: %@", exception.name, exception.reason]];
    }""")
replace(metal_view, "    self.commandQueue = [self.device newCommandQueue];\n    self.autoResizeDrawable", """    self.commandQueue = [self.device newCommandQueue];
    if (!self.commandQueue) {
        FSLabStartupStage(@"renderer-error", @"Metal command queue unavailable");
        return NO;
    }
    FSLabStartupStage(@"renderer-initialized", _pictureTextureCache ?
        @"Direct binding with Core Video texture cache" : @"Direct binding with CPU texture upload available");
    self.autoResizeDrawable""")
replace(metal_view, """- (void)drawRect:(NSRect)dirtyRect
{""", """- (void)labFailRendering:(NSString *)reason
{
    if (self.labRenderFailed) return;
    self.labRenderFailed = YES;
    FSLabStartupStage(@"renderer-error", reason);
    [[NSNotificationCenter defaultCenter] postNotificationName:@"FSLabRendererFailure"
                                                        object:self userInfo:@{@"reason":reason}];
}

- (void)drawRect:(NSRect)dirtyRect
{
    if (self.labRenderFailed) return;
    @try {
        [self labDrawFrame];
    } @catch (NSException *exception) {
        [self labFailRendering:[NSString stringWithFormat:@"Draw %@: %@", exception.name, exception.reason]];
    }
}

- (void)labDrawFrame
{""")
source = metal_view.read_text()
start = source.index("- (void)labDrawFrame\n{")
end = source.index("#pragma mark - snapshot", start)
code = source[start:end]
code = code.replace("    [self.renderSnapshotLock lock];", "    [self.renderSnapshotLock lock];\n    @try {", 1)
code = code.replace("        [self.renderSnapshotLock unlock];\n", "")
code = code.replace("    [self.renderSnapshotLock unlock];\n}", "    } @finally {\n        [self.renderSnapshotLock unlock];\n    }\n}")
source = source[:start] + code + source[end:]
metal_view.write_text(source)
replace(metal_view, """    if (![currentFrame prepareTexturesWithDevice:self.device textureCache:self.pictureTextureCache] ||
        ![self setupPipelineIfNeed:currentFrame.videoPicture blend:currentFrame.hasAlpha]) {
        return;
    }""", """    if (![currentFrame prepareTexturesWithDevice:self.device textureCache:self.pictureTextureCache]) {
        [self labFailRendering:@"Metal could not create textures for the decoded frame"];
        return;
    }
    if (!self.labFirstFrameSubmitted) FSLabStartupStage(@"textures-created", @"Decoded video frame");
    if (![self setupPipelineIfNeed:currentFrame.videoPicture blend:currentFrame.hasAlpha]) {
        [self labFailRendering:@"Metal could not create the video render pipeline"];
        return;
    }""")
replace(metal_view, """    //[renderEncoder popDebugGroup];
    [renderEncoder endEncoding];
    [commandBuffer presentDrawable:drawable];""", """    if (!renderEncoder) {
        [self labFailRendering:@"Metal could not create a frame encoder"];
        return;
    }
    [renderEncoder endEncoding];
    if (!self.labFirstFrameSubmitted) {
        self.labFirstFrameSubmitted = YES;
        FSLabStartupStage(@"first-frame-submitted", @"Metal");
        [drawable addPresentedHandler:^(id<MTLDrawable> presented) {
            if (presented.presentedTime > 0)
                FSLabStartupStage(@"first-frame-displayed", @"Metal drawable presentation callback");
        }];
        __weak FSMetalView *weakView = self;
        [commandBuffer addCompletedHandler:^(id<MTLCommandBuffer> buffer) {
            dispatch_async(dispatch_get_main_queue(), ^{
                FSMetalView *view = weakView;
                if (!view.window) return;
                if (buffer.status == MTLCommandBufferStatusCompleted) {
                    FSLabStartupStage(@"first-frame-gpu-completed", @"Metal command buffer completed");
                    [[NSNotificationCenter defaultCenter] postNotificationName:@"FSLabFirstFrameReady" object:view];
                } else {
                    [view labFailRendering:buffer.error.localizedDescription ?: @"Metal command buffer failed"];
                }
            });
        }];
    }
    [commandBuffer presentDrawable:drawable];""")

renderer = Path("ijkmedia/ijksdl/metal/FSMetalRenderer.m")
replace(renderer, "    NSParameterAssert(defaultLibrary);", "    if (!defaultLibrary) return NO;")
replace(renderer, '    NSAssert(vertexFunction, @"can\'t find Vertex Function:vertexShader");', "    if (!vertexFunction) return NO;")
replace(renderer, '    NSAssert(fragmentFunction, @"can\'t find Fragment Function:%@", fragmentName);', "    if (!fragmentFunction) return NO;")
replace(renderer, '    NSAssert(pipelineState, @"Failed to create pipeline state: %@", error);', "    if (!pipelineState) return NO;")

replace(wrapper, "@implementation FSPlayer {", """extern void FSLabStartupStage(NSString *, NSString *);
@implementation FSPlayer {""")
replace(wrapper, "        case FFP_MSG_OPEN_INPUT: {", """        case FFP_MSG_OPEN_INPUT: {
            FSLabStartupStage(@"demux-open", @"Input opened");""")
replace(wrapper, "        case FFP_MSG_COMPONENT_OPEN: {", """        case FFP_MSG_COMPONENT_OPEN: {
            FSLabStartupStage(@"decoder-initialized", @"Stream components open; VideoToolbox frame pending");""")
replace(wrapper, "            [self updateMonitor4VideoDecoder:avmsg->arg1];", """            [self updateMonitor4VideoDecoder:avmsg->arg1];
            FSLabStartupStage(@"decoder-output", _monitor.vdecoder);""")

replace(metal_view, "    CVReturn ret = CVMetalTextureCacheCreate", """#if TARGET_OS_IOS
    if (![self.device supportsFeatureSet:MTLFeatureSet_iOS_GPUFamily1_v1]) {
        FSLabStartupStage(@"renderer-error", @"Metal GPU family 1 features unavailable");
        return NO;
    }
#endif
    CVReturn ret = CVMetalTextureCacheCreate""")

defs = Path("ijkmedia/ijkplayer/ff_ffplay_def.h")
replace(defs, "    double audio_clock;", """    int labAudioStarved;
    int64_t labLastDriftSample;
    double audio_clock;""")
replace(decoder, '#include "ff_heic_tile.h"', '''#include "ff_heic_tile.h"
extern void FSLabCount(unsigned, uint64_t);
extern void FSLabMax(unsigned, uint64_t);''')
replace(decoder, "                            if (frame->format != AV_PIX_FMT_VIDEOTOOLBOX) {",
        "                            if (frame->format != AV_PIX_FMT_VIDEOTOOLBOX) {\n                                FSLabCount(1, 1);")
replace(decoder, "                            int vdec_type = (frame->format",
        "                            FSLabCount(0, 1);\n                            int vdec_type = (frame->format")
replace(decoder, "    ctx->hw_device_ctx = hw_device_ctx;",
        "    ctx->hw_device_ctx = hw_device_ctx;\n    FSLabCount(13, 1);")
# Do not wait for a decoder on the AudioUnit realtime callback. A subsequent
# callback consumes PCM as soon as it is available.
replace(decoder, "#if defined(_WIN32) || defined(__APPLE__)\n        while (frame_queue_nb_remaining(&is->sampq) == 0) {",
        """#if defined(__APPLE__)
        if (frame_queue_nb_remaining(&is->sampq) == 0) return -1;
#elif defined(_WIN32)
        while (frame_queue_nb_remaining(&is->sampq) == 0) {""")
def replace_audio_callback(old, new):
    source = decoder.read_text()
    start = source.index("static void sdl_audio_callback(void *opaque, Uint8 *stream, int len)\n{")
    prefix, callback = source[:start], source[start:]
    if callback.count(old) != 1:
        raise SystemExit("Audio callback patch marker changed")
    decoder.write_text(prefix + callback.replace(old, new, 1))

replace_audio_callback("""    /* Let's assume the audio driver that is used by SDL has two periods. */
    if (!isnan(is->audio_clock)) {
        double pts = 0.0;""", """    /* Silence inserted in an underrun is not media time. Keep the last real
       audio PTS and stop advancing video until the audio callback has PCM. */
    int starved = len_want == len && !is->paused &&
        !(is->eof && is->auddec.finished == is->audioq.serial);
    if (__atomic_exchange_n(&is->labAudioStarved, starved, __ATOMIC_RELAXED) == 0 && starved)
        FSLabCount(8, 1);
    if (!isnan(is->audio_clock)) {
        double pts = 0.0;""")
source = decoder.read_text()
start = source.index("static void sdl_audio_callback(void *opaque, Uint8 *stream, int len)\n{")
end = source.index("static int audio_open(", start)
audio = source[start:end]
silence = audio.index("        if (len_want - len == 0) {")
pcm = audio.index("        } else {\n            int audio_write_buf_size", silence)
audio = audio[:silence] + "        if (len_want != len) {\n" + audio[pcm + len("        } else {\n"):]
decoder.write_text(source[:start] + audio + source[end:])
replace(decoder, """            /* compute nominal last_duration */
            last_duration = vp_duration""", """            if (!is->step && !is->step_on_seeking && get_master_sync_type(is) == AV_SYNC_AUDIO_MASTER &&
                __atomic_load_n(&is->labAudioStarved, __ATOMIC_RELAXED)) {
                is->frame_timer = av_gettime_relative() / 1000000.0;
                goto display;
            }

            /* compute nominal last_duration */
            last_duration = vp_duration""")
replace(decoder, """        /* -- by bbcallen: replace is->max_frame_duration with AV_NOSYNC_THRESHOLD */""",
        """        int64_t now = av_gettime_relative();
        if (get_master_sync_type(is) == AV_SYNC_AUDIO_MASTER && isfinite(diff) &&
            now - is->labLastDriftSample >= 1000000) {
            is->labLastDriftSample = now;
            uint64_t ms = (uint64_t)(fmin(fabs(diff), 3600) * 1000);
            FSLabCount(9, 1);
            FSLabCount(10, ms);
            FSLabMax(diff >= 0 ? 11 : 12, ms);
        }
        /* -- by bbcallen: replace is->max_frame_duration with AV_NOSYNC_THRESHOLD */""")
# Re-evaluate the low-water gate promptly once enough packets arrive. Do not
# repeatedly run the more expensive aggregate cache calculation while playing.
replace(decoder, "if (abs((int)(io_tick_counter - prev_io_tick_counter)) > BUFFERING_CHECK_PER_MILLISECONDS) {",
        "if (abs((int)(io_tick_counter - prev_io_tick_counter)) > (is->buffering_on ? 50 : BUFFERING_CHECK_PER_MILLISECONDS)) {")
replace(decoder, "SDL_CondWaitTimeout(is->continue_read_thread, wait_mutex, 10);\n            SDL_UnlockMutex(wait_mutex);\n            continue;",
        "SDL_CondWaitTimeout(is->continue_read_thread, wait_mutex, 25);\n            SDL_UnlockMutex(wait_mutex);\n            continue;")
replace(metal_view, "    if (!currentAttach || currentAttach == self.lastDrawnFrame) {",
        "    if (!currentAttach || currentAttach == self.lastDrawnFrame) {\n        if (currentAttach) FSLabCount(7, 1);")
replace(metal_view, """    if (!drawable) {
        return;
    }""", """    if (!drawable) {
        FSLabCount(6, 1);
        return;
    }""")
replace(metal_view, "        keepAliveAttach = nil;",
        "        if (buf.status == MTLCommandBufferStatusCompleted) FSLabCount(3, 1);\n        keepAliveAttach = nil;")
replace(metal_view, "    self.lastDrawnFrame = currentFrame;",
        "    FSLabCount(2, 1);\n    self.lastDrawnFrame = currentFrame;")
replace(textures, "    NSMutableArray *result = [NSMutableArray array];",
        "    extern void FSLabCount(unsigned, uint64_t);\n    NSMutableArray *result = [NSMutableArray array];")
replace(textures, "        if (texture == nil && !cpuLocked)",
        "        if (texture != nil) FSLabCount(4, 1);\n        if (texture == nil && !cpuLocked)")
replace(textures, "device:device];\n        }\n\n        if (texture == nil)",
        "device:device];\n            if (texture) FSLabCount(5, 1);\n        }\n\n        if (texture == nil)")
replace(wrapper, "        case FFP_MSG_FIND_STREAM_INFO: {",
        '        case FFP_MSG_FIND_STREAM_INFO: {\n            FSLabStartupStage(@"stream-discovery", @"Stream information ready");')
replace(wrapper, "        case FFP_MSG_AUDIO_RENDERING_START: {",
        '        case FFP_MSG_AUDIO_RENDERING_START: {\n            FSLabStartupStage(@"audio-output", @"First audio output callback");')

# Keep display-link vsync during motion. Park it only after consecutive callbacks
# without a new picture. A newly published picture or changed overlay wakes it.
replace(metal_view, "@property(nonatomic) BOOL labFirstFrameSubmitted;", """@property(nonatomic) BOOL labFirstFrameSubmitted;
@property(atomic) BOOL labDisplayDormant;
@property(nonatomic) NSUInteger labIdleVSyncs;""")
replace(metal_view, "- (BOOL)refreshAttach:(SDL_TextureOverlay *)overlay", """- (void)labWakeDisplayLink
{
#if TARGET_OS_IOS
    if (!self.labDisplayDormant) return;
    __weak FSMetalView *weakView = self;
    dispatch_async(dispatch_get_main_queue(), ^{
        FSMetalView *view = weakView;
        if (!view || !view.labDisplayDormant || view.isEnterBackground || view.labRenderFailed) return;
        view.labDisplayDormant = NO;
        view.labIdleVSyncs = 0;
        view.displayLinkWrapper.paused = NO;
    });
#endif
}

- (BOOL)refreshAttach:(SDL_TextureOverlay *)overlay""")
replace(metal_view, "    if (frame.overlay != overlay) {",
        "    BOOL overlayChanged = frame.overlay != overlay;\n    if (overlayChanged) {\n        self.lastDrawnFrame = nil;")
replace(metal_view, """        SDL_TextureOverlay_Release(&previous);
    }
    [self.renderSnapshotLock unlock];
    return YES;""", """        SDL_TextureOverlay_Release(&previous);
    }
    [self.renderSnapshotLock unlock];
    if (overlayChanged) [self labWakeDisplayLink];
    return YES;""")
replace(metal_view, """    self.currentFrame = frame;
    return frame != nil;""", """    self.currentFrame = frame;
    if (frame) [self labWakeDisplayLink];
    return frame != nil;""")
replace(metal_view, """        if (currentAttach) FSLabCount(7, 1);
        [self.renderSnapshotLock unlock];
        return;
    }

    self.drawingFrame = currentAttach;""", """        if (currentAttach) FSLabCount(7, 1);
#if TARGET_OS_IOS
        if (++self.labIdleVSyncs >= 8) {
            self.labDisplayDormant = YES;
            // Recheck after publishing dormant so a concurrent publisher either
            // wakes us itself or is visible before we pause.
            FSMetalRenderFrame *published = self.currentFrame;
            if (!published || published == self.lastDrawnFrame)
                self.displayLinkWrapper.paused = YES;
            else
                self.labDisplayDormant = NO;
        }
#endif
        [self.renderSnapshotLock unlock];
        return;
    }

    self.labIdleVSyncs = 0;
    self.drawingFrame = currentAttach;""")
replace(metal_view, """    self.isEnterBackground = NO;
    _displayLinkWrapper.paused = NO;""", """    self.isEnterBackground = NO;
    self.labDisplayDormant = NO;
    self.labIdleVSyncs = 0;
    _displayLinkWrapper.paused = NO;""")

# During an underrun expose the last valid PCM timestamp to the progress client.
# Never publish a timestamp belonging to the audio queue's pre-seek serial.
replace(decoder, """        case AV_SYNC_AUDIO_MASTER:
            val = _get_clock_apply_delay(&is->audclk, apply);
            break;""", """        case AV_SYNC_AUDIO_MASTER:
            if (__atomic_load_n(&is->labAudioStarved, __ATOMIC_RELAXED) &&
                is->audclk.clock_serial == is->audioq.serial)
                val = is->audclk.pts + (apply ? get_clock_extral_delay(&is->audclk) : 0);
            else
                val = _get_clock_apply_delay(&is->audclk, apply);
            break;""")

# Keep the short legacy poll on empty queues, seeks and underruns. On a valid
# frame deadline let ff_vout sleep until that deadline, with a bounded wait.
policy = Path(__file__).with_name("FSDeadlinePolicy.h").read_text()
replace(decoder, "extern void FSLabMax(unsigned, uint64_t);",
        """extern void FSLabMax(unsigned, uint64_t);
extern int FSLabUseDeadlineScheduling(void);
""" + policy)
replace(decoder, "                *remaining_time = FFMIN(is->frame_timer + delay - time, *remaining_time);",
        """                const int deadlineMode = !is->step && !is->step_on_seeking &&
                    !is->seek_req && !is->paused && FSLabUseDeadlineScheduling();
                *remaining_time = FSLabVideoWait(is->frame_timer + delay - time, *remaining_time, deadlineMode);""")
replace(decoder, "        remaining_time = REFRESH_RATE;",
        """        FSLabCount(14, 1);
        remaining_time = REFRESH_RATE;""")
replace(decoder, "        ret = av_read_frame(ic, pkt);",
        """        ret = av_read_frame(ic, pkt);
        FSLabCount(15, 1);
        if (ic->pb && ic->pb->bytes_read >= 0) FSLabMax(16, ic->pb->bytes_read);""")
replace(decoder, "        len2 = swr_convert(is->swr_ctx,",
        """        FSLabCount(17, 1);
        len2 = swr_convert(is->swr_ctx,""")
replace_audio_callback("    ffp->audio_callback_time = av_gettime_relative();",
                       "    FSLabCount(18, 1);\n    ffp->audio_callback_time = av_gettime_relative();")
replace(metal_view, "        @autoreleasepool {\n            [self displayCurrentFrameWithTimestamp:",
        "        FSLabCount(19, 1);\n        @autoreleasepool {\n            [self displayCurrentFrameWithTimestamp:")

# Reuse empty AVPacket descriptors. The queue still moves the refcounted
# payload and side data exactly once, with unchanged FIFO accounting/serials.
queue = Path("ijkmedia/ijkplayer/ff_packet_list.c")
replace(defs, "    MyAVPacketList *recycle_pkt;\n    int recycle_count;",
        "    AVPacket *labPacketCache[16];\n    unsigned labPacketCacheCount;")
replace(queue, '#include "ff_packet_list.h"', '''#include "ff_packet_list.h"
extern void FSLabCount(unsigned, uint64_t);
extern int FSLabUsePacketCache(void);''')
replace(queue, """    pkt1 = av_packet_alloc();
    if (!pkt1) {
        av_packet_unref(pkt);
        return -1;
    }
    av_packet_move_ref(pkt1, pkt);

    SDL_LockMutex(q->mutex);
    ret = packet_queue_put_private(q, pkt1);""", """    const int reuse = FSLabUsePacketCache();
    SDL_LockMutex(q->mutex);
    if (q->abort_request) {
        SDL_UnlockMutex(q->mutex);
        av_packet_unref(pkt);
        return -1;
    }
    if (reuse && q->labPacketCacheCount) {
        pkt1 = q->labPacketCache[--q->labPacketCacheCount];
        FSLabCount(21, 1);
    } else {
        SDL_UnlockMutex(q->mutex);
        pkt1 = av_packet_alloc();
        if (!pkt1) {
            av_packet_unref(pkt);
            return -1;
        }
        FSLabCount(20, 1);
        SDL_LockMutex(q->mutex);
    }
    av_packet_move_ref(pkt1, pkt);
    ret = packet_queue_put_private(q, pkt1);""")
replace(queue, """    packet_queue_flush(q);
    av_fifo_freep2(&q->pkt_list);""", """    packet_queue_flush(q);
    while (q->labPacketCacheCount)
        av_packet_free(&q->labPacketCache[--q->labPacketCacheCount]);
    av_fifo_freep2(&q->pkt_list);""")
replace(queue, """            av_packet_free(&pkt1.pkt);
            ret = 1;""", """            // move_ref resets the source packet, including its side data.
            if (FSLabUsePacketCache() && q->labPacketCacheCount < FF_ARRAY_ELEMS(q->labPacketCache))
                q->labPacketCache[q->labPacketCacheCount++] = pkt1.pkt;
            else
                av_packet_free(&pkt1.pkt);
            ret = 1;""")
replace(decoder, "extern int FSLabUseDeadlineScheduling(void);",
        "extern int FSLabUseDeadlineScheduling(void);\nextern int FSLabUsePacketCache(void);")
replace(decoder, """                        int sub_pending_stream;
                        int sub_stream = ff_sub_get_current_stream(is->ffSub, &sub_pending_stream);""", """                        if (FSLabUsePacketCache() && st->codecpar->codec_type != AVMEDIA_TYPE_SUBTITLE) {
                            FSLabCount(22, 1);
                            av_packet_unref(pkt);
                            break;
                        }
                        int sub_pending_stream;
                        int sub_stream = ff_sub_get_current_stream(is->ffSub, &sub_pending_stream);""")

profile_declarations = """extern uint64_t FSLabProfileBegin(unsigned);
extern void FSLabProfileEnd(unsigned, uint64_t);"""
replace(decoder, "extern int FSLabUsePacketCache(void);",
        "extern int FSLabUsePacketCache(void);\n" + profile_declarations)
replace(queue, "extern int FSLabUsePacketCache(void);",
        "extern int FSLabUsePacketCache(void);\n" + profile_declarations)
replace(decoder, "        ret = av_read_frame(ic, pkt);",
        """        uint64_t labReadCPU = FSLabProfileBegin(0);
        ret = av_read_frame(ic, pkt);
        FSLabProfileEnd(0, labReadCPU);""")
replace(queue, "    const int reuse = FSLabUsePacketCache();",
        "    uint64_t labEnqueueCPU = FSLabProfileBegin(1);\n    const int reuse = FSLabUsePacketCache();")
replace(queue, """    if (ret < 0)
        av_packet_free(&pkt1);

    return ret;""", """    if (ret < 0)
        av_packet_free(&pkt1);

    FSLabProfileEnd(1, labEnqueueCPU);
    return ret;""")
# Resample counts already exist. Do not query Mach CPU time on CoreAudio's
# realtime callback, even in developer profiling.
replace(metal_view, "        [self labDrawFrame];",
        """        uint64_t labDrawCPU = FSLabProfileBegin(3);
        [self labDrawFrame];
        FSLabProfileEnd(3, labDrawCPU);""")

# Inline Apple presentation from the same scheduled VideoToolbox surfaces.
replace(metal_view, "@property(nonatomic) BOOL labFirstFrameSubmitted;", """@property(nonatomic) BOOL labFirstFrameSubmitted;
@property(nonatomic,strong) AVSampleBufferDisplayLayer *labNativeLayer;
@property(nonatomic,strong) FSMetalRenderFrame *labNativeLastBuffer;
@property(nonatomic) BOOL labNativeSeeking, labNativeMode, labNativeDeliveryPending;
@property(nonatomic,strong) id labNativeFormat;
@property(nonatomic,strong) id<MTLTexture> labNativeSubtitleTexture;
@property(nonatomic) CGSize labNativeSubtitleSize;
@property(nonatomic,strong) dispatch_queue_t labNativeQueue;
@property(nonatomic,strong) id<MTLTexture> labNativePendingSubtitle;
@property(nonatomic) NSUInteger labNativeGeneration;
@property(nonatomic) BOOL labNativeSubtitlePending, labNativeSubtitleNeedsRetry;
- (void)labScheduleNativeFrame;
- (void)labDrawPendingSubtitle;""")
replace(metal_view, "static _Atomic int labDeadlineMode;", """static _Atomic int labNativePresentation;
__attribute__((visibility("default"))) void FSLabSetNativePresentation(int enabled) {
    atomic_store_explicit(&labNativePresentation, enabled, memory_order_relaxed);
}
static _Atomic int labDeadlineMode;""")
replace(metal_view, "    [self setupDisplayLink];", """    self.labNativeMode = atomic_load_explicit(&labNativePresentation, memory_order_relaxed);
    if (self.labNativeMode) self.labNativeQueue = dispatch_queue_create("org.stremiolab.sample-enqueue", DISPATCH_QUEUE_SERIAL);
    [self setupDisplayLink];""")
replace(metal_view, "- (void)labDrawFrame\n{",
    Path(__file__).with_name("FSNativePresentation.inc").read_text() + """
- (void)labDrawFrame
{
    if (self.labNativeMode) {
        return;
    }""")
replace(metal_view, """        [super layoutSubviews];
        CGSize pixels""", """        [super layoutSubviews];
        if (self.labNativeMode) {
            [self labAttachNativeLayer];
            [CATransaction begin];
            [CATransaction setDisableActions:YES];
            self.labNativeLayer.frame = self.frame;
            [CATransaction commit];
        }
        CGSize pixels""")
replace(metal_view, "    if (self.window) {\n        if (@available(iOS 16.0, *)) {",
        """    if (self.labNativeMode && !self.window) {
        [self labResetNativeLayerRemoving:YES];
    }
    if (self.window) {
        if (@available(iOS 16.0, *)) {""")
replace(metal_view, """    if (!currentAttach || currentAttach == self.lastDrawnFrame) {""",
        """    if (!currentAttach || (currentAttach == self.lastDrawnFrame &&
        (!self.labNativeMode || self.labFirstFrameSubmitted))) {""")
replace(metal_view, "    self.isEnterBackground = YES;\n    _displayLinkWrapper.paused = YES;",
        """    self.isEnterBackground = YES;
    if (self.labNativeMode) [self labResetNativeLayerRemoving:NO];
    _displayLinkWrapper.paused = YES;""")
replace(wrapper, "extern void FSLabStartupStage(NSString *, NSString *);",
        """extern void FSLabStartupStage(NSString *, NSString *);
@interface FSMetalView (LabInlineSeek)
- (void)labFlushInlineVideo;
- (void)labResumeInlineVideoAfterSeek;
@end""")
replace(wrapper, """    _seeking = YES;
    _canUpdateAccurateSeek = NO;""", """    if ([_view isKindOfClass:FSMetalView.class])
        [(FSMetalView *)_view labFlushInlineVideo];
    _seeking = YES;
    _canUpdateAccurateSeek = NO;""")
replace(wrapper, """        case FFP_MSG_ACCURATE_SEEK_COMPLETE: {""",
        """        case FFP_MSG_ACCURATE_SEEK_COMPLETE: {
            if ([_view isKindOfClass:FSMetalView.class])
                [(FSMetalView *)_view labResumeInlineVideoAfterSeek];""")

replace(metal_view, """    [self updateBackgroundTransparencyForFrame:currentAttach force:NO];""",
        """    if (!self.labNativeMode)
        [self updateBackgroundTransparencyForFrame:currentAttach force:NO];""")

# Native presentation takes the paced producer event directly. Metal retains
# its original display link and lifecycle.
replace(metal_view, "- (void)setupDisplayLink {", """- (void)setupDisplayLink {
    if (self.labNativeMode) return;""")
replace(metal_view, """    if (!self.labDisplayDormant) return;""", """    if (self.labNativeMode) {
        [self labScheduleNativeFrame];
        return;
    }
    if (!self.labDisplayDormant) return;""")
replace(metal_view, """            self.labNativeLayer.frame = self.frame;
            [CATransaction commit];""", """            self.labNativeLayer.frame = self.frame;
            [CATransaction commit];
            [self labScheduleNativeFrame];
            [self labDrawPendingSubtitle];""")
replace(metal_view, """    self.labIdleVSyncs = 0;
    _displayLinkWrapper.paused = NO;""", """    self.labIdleVSyncs = 0;
    if (self.labNativeMode) [self labScheduleNativeFrame];
    _displayLinkWrapper.paused = NO;""")

replace(metal_view, """    FSLabStartupStage(@"renderer-initialized", _pictureTextureCache ?
        @"Direct binding with Core Video texture cache" : @"Direct binding with CPU texture upload available");""",
        """    FSLabStartupStage(@"renderer-initialized", self.labNativeMode ? @"Apple samples with a Metal subtitle overlay" :
        (_pictureTextureCache ? @"Direct binding with Core Video texture cache" : @"Direct binding with CPU texture upload available"));""")

replace(metal_view, "    CVReturn ret = CVMetalTextureCacheCreate(kCFAllocatorDefault, NULL, self.device, NULL, &_pictureTextureCache);",
        """    CVReturn ret = self.labNativeMode ? kCVReturnSuccess :
        CVMetalTextureCacheCreate(kCFAllocatorDefault, NULL, self.device, NULL, &_pictureTextureCache);""")
replace(metal_view, """    self.commandQueue = [self.device newCommandQueue];
    if (!self.commandQueue) {""", """    if (!self.labNativeMode) self.commandQueue = [self.device newCommandQueue];
    if (!self.labNativeMode && !self.commandQueue) {""")

# Separate engine shares the already linked FFmpeg libraries. It does not
# instantiate FSPlayer or use IJKPlayer's playback/scheduler queues.
for filename in ("SLNativeMKV.h", "SLNativeMKV.m", "SLNativeRange.inc", "SLPacketStorage.h", "SLRangePolicy.h", "SLReadAhead.h"):
    Path("ijkmedia", filename).write_bytes(Path(__file__).with_name(filename).read_bytes())
