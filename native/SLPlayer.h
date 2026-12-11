#import <UIKit/UIKit.h>

@interface SLPlayer : UIViewController
- (instancetype)initWithURL:(NSURL *)url
                    format:(NSString *)format
                     title:(NSString *)title
                    offset:(double)offset
                    report:(void (^)(NSString *event, double time, double duration))report;
@end
