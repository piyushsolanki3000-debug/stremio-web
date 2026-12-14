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
shader = Path("ijkmedia/ijksdl/metal/FSMetalShaders.metal")
source = shader.read_text()
start = source.index("// MARK: - Argument Buffer Fragment Shaders")
end = source.index("// MARK: - Direct Parameter Binding Fragment Shaders")
shader.write_text(source[:start] + source[end:])
