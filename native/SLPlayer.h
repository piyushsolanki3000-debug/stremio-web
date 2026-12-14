#import <UIKit/UIKit.h>

@interface SLPlayer : UIViewController
- (instancetype)initWithURL:(NSURL *)url
                    format:(NSString *)format
                     title:(NSString *)title
                    offset:(double)offset
                    report:(void (^)(NSString *event, double time, double duration))report;
@property(nonatomic) BOOL collectBatteryDiagnostics;
@property(nonatomic) BOOL batterySaverAtStart;
@property(nonatomic) BOOL localPlayback;
@property(nonatomic) BOOL saverEligible;
@property(nonatomic) BOOL saverRejected;
@property(nonatomic) BOOL saverRelaxed;
@property(nonatomic,copy) NSString *requestedEngine;
@property(nonatomic,copy) void (^interfaceAction)(NSString *action, id value);
- (void)updateInterface:(NSDictionary *)payload;
- (void)detach;
- (void)reuseLoadingInterfaceFrom:(SLPlayer *)preflight;
- (double)confirmedTime;
- (NSDictionary *)batteryDiagnostics;
- (void)start;
- (void)close;
- (void)finish:(NSString *)event;
- (void)setPlaybackPaused:(BOOL)paused;
@property(nonatomic, readonly) NSUInteger seekSequence;
- (void)seekTo:(double)time sequence:(NSUInteger)sequence;
- (NSArray<NSDictionary *> *)embeddedSubtitleTracks;
- (void)selectEmbeddedSubtitle:(NSInteger)identifier;
- (void)loadAudioTracks:(void (^)(NSArray<NSDictionary *> *tracks))completion;
- (void)selectAudioTrack:(NSInteger)identifier;
- (void)sampleAudio:(void (^)(double start, NSArray<NSNumber *> *levels))result;
- (void)cancelAudioSample;
@end
