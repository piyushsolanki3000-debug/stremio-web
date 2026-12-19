#import "SLMacVLCVideo.h"
#import <QuartzCore/QuartzCore.h>
#import <objc/runtime.h>
#include <vlc/vlc.h>

typedef struct {
    void *pixels;
    unsigned width, height, stride;
} SLVideoBuffer;

@interface SLMacVLCVideo () {
    SLVideoBuffer _buffer;
    BOOL _pending;
}
@property(atomic,readwrite) BOOL receivedFrame;
- (unsigned)configureWidth:(unsigned)width height:(unsigned)height pitch:(unsigned *)pitch;
- (void *)videoPixels;
- (void)displayVideo;
- (void)freeVideoBuffer;
@end

static unsigned SLFormat(void **opaque, char *chroma, unsigned *width, unsigned *height,
                         unsigned *pitches, unsigned *lines) {
    SLMacVLCVideo *view = (__bridge SLMacVLCVideo *)*opaque;
    memcpy(chroma,"RV32",4);
    lines[0] = *height;
    return [view configureWidth:*width height:*height pitch:pitches];
}
static void SLCleanup(void *opaque) {
    [(__bridge SLMacVLCVideo *)opaque freeVideoBuffer];
}
static void *SLLock(void *opaque, void **planes) {
    *planes = [(__bridge SLMacVLCVideo *)opaque videoPixels];
    return NULL;
}
static void SLDisplay(void *opaque, void *picture) {
    @autoreleasepool { [(__bridge SLMacVLCVideo *)opaque displayVideo]; }
}

@implementation SLMacVLCVideo
- (VLCMediaPlayer *)playerWithOptions:(NSArray<NSString *> *)options {
    self.wantsLayer = YES;
    self.layer.contentsGravity = kCAGravityResizeAspect;
    self.layer.backgroundColor = NSColor.blackColor.CGColor;
    VLCLibrary *library = [[VLCLibrary alloc] initWithOptions:options];
    if (!library.instance) return nil;
    libvlc_media_player_t *raw = libvlc_media_player_new(library.instance);
    if (!raw) return nil;
    VLCMediaPlayer *player = [[VLCMediaPlayer alloc] initWithLibVLCInstance:raw andLibrary:library];
    if (!player) { libvlc_media_player_release(raw); return nil; }
    objc_setAssociatedObject(player,@selector(playerWithOptions:),self,OBJC_ASSOCIATION_RETAIN_NONATOMIC);
    libvlc_video_set_callbacks(raw,SLLock,NULL,SLDisplay,(__bridge void *)self);
    libvlc_video_set_format_callbacks(raw,SLFormat,SLCleanup);
    return player;
}
- (unsigned)configureWidth:(unsigned)width height:(unsigned)height pitch:(unsigned *)pitch {
    if (!width || !height || width > 4096 || height > 2304) return 0;
    unsigned stride = (width*4 + 63) & ~63u;
    void *pixels = NULL;
    if (posix_memalign(&pixels,64,(size_t)stride*height)) return 0;
    [self freeVideoBuffer];
    _buffer = (SLVideoBuffer){pixels,width,height,stride};
    *pitch = stride;
    return 1;
}
- (void *)videoPixels { return _buffer.pixels; }
- (void)freeVideoBuffer { free(_buffer.pixels); _buffer = (SLVideoBuffer){0}; }
- (void)displayVideo {
    if (!_buffer.pixels) return;
    @synchronized (self) {
        if (_pending) return;
        _pending = YES;
    }
    SLVideoBuffer frame = _buffer;
    // VLC reuses its output storage after the callback. Core Animation owns
    // one immutable frame, with at most one more queued for the main thread.
    NSData *data = [NSData dataWithBytes:frame.pixels length:(size_t)frame.stride*frame.height];
    dispatch_async(dispatch_get_main_queue(), ^{
        CGDataProviderRef provider = CGDataProviderCreateWithCFData((__bridge CFDataRef)data);
        CGColorSpaceRef color = CGColorSpaceCreateDeviceRGB();
        CGImageRef image = CGImageCreate(frame.width,frame.height,8,32,frame.stride,color,
            kCGBitmapByteOrder32Little | kCGImageAlphaNoneSkipFirst,provider,NULL,false,kCGRenderingIntentDefault);
        if (image) {
            self.layer.contents = (__bridge id)image;
            self.receivedFrame = YES;
            CGImageRelease(image);
        }
        CGColorSpaceRelease(color);
        CGDataProviderRelease(provider);
        @synchronized (self) { self->_pending = NO; }
    });
}
- (void)dealloc { [self freeVideoBuffer]; }
@end
