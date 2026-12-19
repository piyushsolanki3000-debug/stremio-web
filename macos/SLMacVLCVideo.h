#import <AppKit/AppKit.h>
#import <VLCKit/VLCKit.h>

@interface SLMacVLCVideo : NSView
@property(atomic,readonly) BOOL receivedFrame;
- (VLCMediaPlayer *)playerWithOptions:(NSArray<NSString *> *)options;
@end
