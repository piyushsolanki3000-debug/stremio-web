#import <AVFoundation/AVFoundation.h>
#import <AudioToolbox/AudioToolbox.h>

@interface SLNativeMKV : NSObject
@property(nonatomic,readonly) AVSampleBufferDisplayLayer *layer;
@property(atomic,readonly) double duration;
@property(nonatomic,readonly) double time;
@property(atomic,readonly) BOOL primed;
@property(nonatomic,readonly) BOOL ended;
@property(atomic,readonly,copy) NSString *failure;
@property(nonatomic,readonly) NSDictionary *metrics;
- (void)open:(NSURL *)url offset:(double)offset;
- (void)setPaused:(BOOL)paused;
- (void)seek:(double)time completion:(void (^)(BOOL))completion;
- (void)close;
@end

// Export only the factory as the app and compatibility engine share one
// installation of the pinned FFmpeg libraries.
extern SLNativeMKV *SLCreateNativeMKV(void);
