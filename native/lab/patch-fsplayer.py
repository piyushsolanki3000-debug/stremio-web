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
# The ordinary audio output already copies into AudioUnit's buffer. Observe that
# buffer only during optional subtitle sync, without copying to a second ring.
source = decoder.read_text()
start = source.index("    //以下计算以 2 bytes", source.index("/* copy samples for viewing"))
end = source.index("\n}", start)
source = source[:start] + """    if (ffp->audio_samples_callback)
        ffp->audio_samples_callback(ffp->inject_opaque, (int16_t *)samples, samples_size,
                                    is->audio_tgt.freq, is->audio_tgt.ch_layout.nb_channels);""" + source[end:]
decoder.write_text(source)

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
