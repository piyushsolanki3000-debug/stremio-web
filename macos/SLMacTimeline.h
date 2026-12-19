#import <AppKit/AppKit.h>

NSString *SLPlaybackTimestamp(double seconds);

@interface SLMacTimeline : NSView
@property(nonatomic) double fraction, bufferedFraction, duration;
@property(nonatomic,readonly) BOOL dragging;
@property(nonatomic,copy) void (^preview)(double seconds, BOOL visible);
@property(nonatomic,copy) void (^commit)(double seconds);
@end
