#import "SLPlayer.h"
#import "MSPlaybackPolicy.h"
#import <AVKit/AVKit.h>
#import <MobileVLCKit/MobileVLCKit.h>
#import <math.h>

// StremIOS, Siddhant Rai. See StremIOS-LICENSE.txt.
#include "SLVLCRetirement.inc"

@interface SLPlayer ()
@property(nonatomic,strong) NSURL *url;
@property(nonatomic,strong) NSString *format;
@property double offset;
@property(copy) void (^report)(NSString *, double, double);
@property(nonatomic,strong) AVPlayerViewController *apple;
@property(nonatomic,strong) VLCMediaPlayer *vlc;
@property(nonatomic,strong) UIView *surface;
@property(nonatomic,strong) UIButton *toggle;
@property(nonatomic,strong) UISlider *seek;
@property(nonatomic,strong) UILabel *status;
@property(nonatomic,strong) NSTimer *timer;
@property(nonatomic,strong) NSDate *started;
@property BOOL ready;
@property BOOL seeking;
@property BOOL closed;
@property BOOL applePositioned;
@property(nonatomic,strong) id appleEnded;
@property double savedTime;
@property double savedDuration;
@end

@implementation SLPlayer
- (instancetype)initWithURL:(NSURL *)url format:(NSString *)format title:(NSString *)title
                     offset:(double)offset report:(void (^)(NSString *, double, double))report {
    if ((self = [super init])) {
        _url = url;
        _format = [format copy];
        _offset = isfinite(offset) && offset > 0 ? offset : 0;
        _report = [report copy];
        self.title = title;
        self.modalPresentationStyle = UIModalPresentationFullScreen;
    }
    return self;
}

- (void)viewDidLoad {
    [super viewDidLoad];
    self.view.backgroundColor = UIColor.blackColor;
    UIView *surface = [UIView new];
    surface.backgroundColor = UIColor.blackColor;
    surface.translatesAutoresizingMaskIntoConstraints = NO;
    [self.view addSubview:surface];
    self.surface = surface;

    UIButton *done = [self button:@"Done" action:@selector(close)];
    UILabel *title = [UILabel new];
    title.text = self.title;
    title.textColor = UIColor.whiteColor;
    title.lineBreakMode = NSLineBreakByTruncatingTail;
    [done setContentCompressionResistancePriority:UILayoutPriorityRequired forAxis:UILayoutConstraintAxisHorizontal];
    UIStackView *header = [[UIStackView alloc] initWithArrangedSubviews:@[done, title]];
    header.spacing = 16;
    header.translatesAutoresizingMaskIntoConstraints = NO;
    [self.view addSubview:header];

    UILayoutGuide *safe = self.view.safeAreaLayoutGuide;
    [NSLayoutConstraint activateConstraints:@[
        [header.topAnchor constraintEqualToAnchor:safe.topAnchor],
        [header.leadingAnchor constraintEqualToAnchor:safe.leadingAnchor constant:14],
        [header.trailingAnchor constraintEqualToAnchor:safe.trailingAnchor constant:-14],
        [header.heightAnchor constraintEqualToConstant:44],
        [surface.topAnchor constraintEqualToAnchor:header.bottomAnchor],
        [surface.leadingAnchor constraintEqualToAnchor:safe.leadingAnchor],
        [surface.trailingAnchor constraintEqualToAnchor:safe.trailingAnchor],
        [surface.bottomAnchor constraintEqualToAnchor:safe.bottomAnchor]
    ]];

    self.status = [UILabel new];
    self.status.textColor = UIColor.whiteColor;
    self.status.backgroundColor = [UIColor colorWithWhite:0 alpha:0.8];
    self.status.textAlignment = NSTextAlignmentCenter;
    self.status.translatesAutoresizingMaskIntoConstraints = NO;
    [self.view addSubview:self.status];
    [NSLayoutConstraint activateConstraints:@[
        [self.status.centerXAnchor constraintEqualToAnchor:surface.centerXAnchor],
        [self.status.centerYAnchor constraintEqualToAnchor:surface.centerYAnchor],
        [self.status.widthAnchor constraintEqualToAnchor:surface.widthAnchor]
    ]];
}

- (UIButton *)button:(NSString *)title action:(SEL)action {
    UIButton *button = [UIButton buttonWithType:UIButtonTypeSystem];
    [button setTitle:title forState:UIControlStateNormal];
    [button setTitleColor:UIColor.whiteColor forState:UIControlStateNormal];
    [button addTarget:self action:action forControlEvents:UIControlEventTouchUpInside];
    return button;
}

- (void)viewDidAppear:(BOOL)animated {
    [super viewDidAppear:animated];
    if (self.started || self.closed) return;
    AVAudioSession *audio = AVAudioSession.sharedInstance;
    [audio setCategory:AVAudioSessionCategoryPlayback mode:AVAudioSessionModeMoviePlayback options:0 error:NULL];
    [audio setActive:YES error:NULL];
    if ([self.format isEqualToString:@"mkv"]) [self startVLC];
    else [self startApple];
    __weak SLPlayer *weakSelf = self;
    self.timer = [NSTimer scheduledTimerWithTimeInterval:0.4 repeats:YES block:^(NSTimer *timer) {
        [weakSelf tick];
    }];
}

- (void)startApple {
    self.started = [NSDate date];
    self.status.text = @"Loading video…";
    self.apple = [AVPlayerViewController new];
    self.apple.player = [AVPlayer playerWithURL:self.url];
    [self addChildViewController:self.apple];
    self.apple.view.frame = self.surface.bounds;
    self.apple.view.autoresizingMask = UIViewAutoresizingFlexibleWidth | UIViewAutoresizingFlexibleHeight;
    [self.surface addSubview:self.apple.view];
    [self.apple didMoveToParentViewController:self];
    __weak SLPlayer *weakSelf = self;
    self.appleEnded = [NSNotificationCenter.defaultCenter addObserverForName:AVPlayerItemDidPlayToEndTimeNotification
        object:self.apple.player.currentItem queue:NSOperationQueue.mainQueue usingBlock:^(NSNotification *note) {
            SLPlayer *player = weakSelf;
            if (!player) return;
            [player tick];
            [player finish:@"ended"];
        }];
    if (self.offset <= 0) {
        self.applePositioned = YES;
        [self.apple.player play];
    }
}

- (void)removeApple {
    if (self.appleEnded) [NSNotificationCenter.defaultCenter removeObserver:self.appleEnded];
    self.appleEnded = nil;
    [self.apple.player pause];
    [self.apple willMoveToParentViewController:nil];
    [self.apple.view removeFromSuperview];
    [self.apple removeFromParentViewController];
    self.apple = nil;
}

- (void)startVLC {
    [self removeApple];
    self.started = [NSDate date];
    self.status.text = @"Loading video…";
    UIView *video = [[UIView alloc] initWithFrame:self.surface.bounds];
    video.autoresizingMask = UIViewAutoresizingFlexibleWidth | UIViewAutoresizingFlexibleHeight;
    [self.surface addSubview:video];
    self.vlc = [[VLCMediaPlayer alloc] initWithOptions:@[@"--quiet", @"--no-video-title-show", @"--no-osd"]];
    self.vlc.libraryInstance.loggers = nil;
    self.vlc.drawable = video;
    self.vlc.media = [VLCMedia mediaWithURL:self.url];
    self.vlc.audio.muted = self.offset > 0;
    [self.vlc play];

    self.toggle = [self button:@"Pause" action:@selector(toggleVLC)];
    [self.toggle.widthAnchor constraintGreaterThanOrEqualToConstant:56].active = YES;
    self.seek = [UISlider new];
    self.seek.accessibilityLabel = @"Playback position";
    self.seek.enabled = NO;
    [self.seek addTarget:self action:@selector(seekVLC) forControlEvents:UIControlEventTouchUpInside | UIControlEventTouchUpOutside | UIControlEventTouchCancel | UIControlEventValueChanged];
    UIStackView *controls = [[UIStackView alloc] initWithArrangedSubviews:@[self.toggle, self.seek]];
    controls.spacing = 12;
    controls.backgroundColor = [UIColor colorWithWhite:0.1 alpha:0.9];
    controls.translatesAutoresizingMaskIntoConstraints = NO;
    [self.surface addSubview:controls];
    [NSLayoutConstraint activateConstraints:@[
        [controls.leadingAnchor constraintEqualToAnchor:self.surface.leadingAnchor constant:12],
        [controls.trailingAnchor constraintEqualToAnchor:self.surface.trailingAnchor constant:-12],
        [controls.bottomAnchor constraintEqualToAnchor:self.surface.bottomAnchor],
        [controls.heightAnchor constraintEqualToConstant:48]
    ]];
}

- (void)toggleVLC {
    if (self.vlc.isPlaying) [self.vlc pause];
    else [self.vlc play];
}

- (void)seekVLC {
    if (!self.seek.isTracking && self.vlc.isSeekable && self.savedDuration > 0)
        self.vlc.time = [VLCTime timeWithNumber:@(self.seek.value * self.savedDuration * 1000)];
}

- (void)tick {
    double time = self.vlc ? self.vlc.time.value.doubleValue / 1000 : CMTimeGetSeconds(self.apple.player.currentTime);
    double duration = self.vlc ? self.vlc.media.length.value.doubleValue / 1000 : CMTimeGetSeconds(self.apple.player.currentItem.duration);
    BOOL expired = -self.started.timeIntervalSinceNow > 18;
    BOOL failed = self.vlc ? self.vlc.state == VLCMediaPlayerStateError :
        self.apple.player.currentItem.status == AVPlayerItemStatusFailed;
    if (failed || (!self.ready && expired)) {
        if (!self.vlc && !self.ready && ![self.format isEqualToString:@"hls"]) {
            self.seeking = NO;
            [self startVLC];
        } else {
            [self finish:@"failed"];
        }
        return;
    }
    if (!isfinite(duration) || duration <= 0) duration = 0;
    if (self.ready && UIApplication.sharedApplication.applicationState == UIApplicationStateBackground && self.vlc.isPlaying)
        [self.vlc pause];
    if (!isfinite(time) || time < 0) time = 0;
    if (!self.ready) {
        BOOL output = self.vlc ? self.vlc.hasVideoOut && time > 0 &&
            self.vlc.media.statistics.displayedPictures > 0 :
            self.apple.player.currentItem.status == AVPlayerItemStatusReadyToPlay;
        if (!output || self.seeking) return;
        // Wait for seekability and duration before restoring a saved position.
        if (self.offset >= 5 && (!duration || (self.vlc && !self.vlc.isSeekable))) return;
        double target = MSResumePosition(self.offset, duration);
        if (target > 0) {
            if (self.vlc) {
                if (fabs(time - target) > 2) {
                    if (!self.seeking && !self.seek.tag) {
                        self.seek.tag = 1;
                        self.vlc.time = [VLCTime timeWithNumber:@(target * 1000)];
                    }
                    return;
                }
            } else {
                self.seeking = YES;
                __weak SLPlayer *weakSelf = self;
                [self.apple.player seekToTime:CMTimeMakeWithSeconds(target, 1000) toleranceBefore:kCMTimeZero toleranceAfter:kCMTimeZero completionHandler:^(BOOL finished) {
                    dispatch_async(dispatch_get_main_queue(), ^{
                        SLPlayer *player = weakSelf;
                        if (!player || player.closed || !player.apple) return;
                        player.seeking = NO;
                        if (finished) {
                            player.applePositioned = YES;
                            player.offset = 0;
                            [player.apple.player play];
                        }
                    });
                }];
                return;
            }
        }
        self.vlc.audio.muted = NO;
        if (self.apple && !self.applePositioned) {
            self.applePositioned = YES;
            [self.apple.player play];
        }
        if (self.apple && time <= 0) return;
        self.ready = YES;
        self.status.hidden = YES;
        self.report(@"ready", time, duration);
    }
    if (self.vlc) {
        self.seek.enabled = duration > 0 && self.vlc.isSeekable;
        if (!self.seek.isTracking && duration > 0) self.seek.value = time / duration;
        [self.toggle setTitle:self.vlc.isPlaying ? @"Pause" : @"Play" forState:UIControlStateNormal];
    }
    if (self.vlc && self.vlc.state == VLCMediaPlayerStateEnded) {
        [self finish:@"ended"];
        return;
    }
    self.savedTime = time;
    self.savedDuration = duration;
    self.report(@"progress", time, duration);
}

- (void)close {
    [self finish:@"closed"];
}

- (void)finish:(NSString *)event {
    if (self.closed) return;
    self.closed = YES;
    [self.timer invalidate];
    [self removeApple];
    if (self.vlc) {
        [MSVLCRetirement retire:self.vlc completion:nil];
        self.vlc = nil;
    }
    [AVAudioSession.sharedInstance setActive:NO withOptions:AVAudioSessionSetActiveOptionNotifyOthersOnDeactivation error:NULL];
    [self dismissViewControllerAnimated:YES completion:^{
        self.report(event, self.savedTime, self.savedDuration);
    }];
}
@end
