#import <UIKit/UIKit.h>

@interface SLPlaybackChrome : UIView <UIGestureRecognizerDelegate, UITableViewDataSource, UITableViewDelegate>
@property(nonatomic, copy) void (^action)(NSString *name, id value);
- (void)updateBatterySaver:(BOOL)enabled announce:(BOOL)announce;
- (void)setEngineIndicator:(NSString *)engine;
- (void)configure:(NSDictionary *)metadata;
- (void)updateTime:(double)time duration:(double)duration confirmed:(BOOL)confirmed;
- (void)setPlaying:(BOOL)playing;
- (void)setLoading:(BOOL)loading;
- (void)showPlaybackFailure:(NSString *)message;
- (BOOL)needsFineClockAtTime:(double)time duration:(double)duration;
- (double)creditsBoundaryForDuration:(double)duration;
- (void)setEmbeddedCaption:(NSString *)text;
- (void)setCaptionModel:(NSDictionary *)model;
- (void)showMenu:(NSDictionary *)menu;
- (void)clearMenu;
- (void)invalidate;
@end
