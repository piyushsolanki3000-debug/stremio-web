#import <AppKit/AppKit.h>
@class AVPlayer;

@interface SLPlaybackChrome : NSView
@property(nonatomic, copy) void (^action)(NSString *name, id value);
- (void)updateBatterySaver:(BOOL)enabled announce:(BOOL)announce;
- (void)setVLCAudioSyncAvailable:(BOOL)available offset:(NSInteger)milliseconds;
- (void)setAirPlayPlayer:(AVPlayer *)player;
- (void)setEngineIndicator:(NSString *)engine;
- (void)configure:(NSDictionary *)metadata;
- (void)updateTime:(double)time duration:(double)duration confirmed:(BOOL)confirmed;
- (void)setBufferedTime:(double)time;
- (void)setPlaying:(BOOL)playing;
- (void)setLoading:(BOOL)loading;
- (void)showPlaybackFailure;
- (BOOL)needsFineClockAtTime:(double)time duration:(double)duration;
- (double)creditsBoundaryForDuration:(double)duration;
- (void)setCaptionModel:(NSDictionary *)model;
- (void)showMenu:(NSDictionary *)menu;
- (void)clearMenu;
- (void)invalidate;
@end
