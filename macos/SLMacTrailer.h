#import <AppKit/AppKit.h>

@interface SLMacTrailer : NSObject
- (void)showVideo:(NSString *)video title:(NSString *)title inWindow:(NSWindow *)parent;
- (void)close;
@end
