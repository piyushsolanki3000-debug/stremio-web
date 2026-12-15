#import <sys/resource.h>
#import <mach/mach.h>
#import <pthread.h>
#import "SLPlayer.h"
#import "SLPlaybackChrome.h"
#import "SLAudioSampler.h"
#import "MSPlaybackPolicy.h"
#import "SLContainerProbe.h"
#import "lab/SLNativeMKV.h"
#import <AVKit/AVKit.h>
#import <VideoToolbox/VideoToolbox.h>
#import <FSPlayer/FSPlayer.h>
extern void FSLabResetCounters(void);
extern void FSLabSetOperationProfiling(int enabled);
extern NSDictionary *FSLabOperationProfile(void);
extern void FSLabSetNativePresentation(int enabled);
extern void FSLabSetPacketCache(int enabled);
extern void FSLabSetDeadlineMode(int enabled);
extern uint64_t FSLabReadCounter(unsigned kind);
extern NSDictionary *FSLabPipelineCounters(void);
extern void FSLabStartupStage(NSString *stage, NSString *detail);
#include <errno.h>
#import <math.h>

// StremIOS, Siddhant Rai. See StremIOS-LICENSE.txt.

#include "SLRangeProbe.inc"

@interface SLPlayer ()
@property(nonatomic,strong) NSURL *url;
@property(nonatomic,strong) NSString *format;
@property double offset;
@property(copy) void (^report)(NSString *, double, double);
@property(nonatomic,strong) AVPlayer *apple;
@property(nonatomic,strong) AVPlayerLayer *appleLayer;
@property(nonatomic,strong) FSPlayer *fs;
@property(nonatomic,strong) SLNativeMKV *nativeMKV;
@property BOOL nativeSeekDispatched;
@property double nativeArtworkDismissedMs;
@property(nonatomic,strong) id fsFinished;
@property(nonatomic,strong) id fsBufferObserver, fsPreparedObserver;
@property BOOL fsBuild4Comparison, fsNativePresentation, fsProfileLight;
@property double fsResumeIssuedAt, fsResumeConfirmedAt;
@property double fsBufferStarted, fsEngineBufferSeconds;
@property NSUInteger fsEngineBufferEvents;
@property(nonatomic,strong) id fsRendererFailure;
@property(nonatomic,strong) id fsFirstFrameObserver;
@property double fsLastPresentation, fsLastClock, fsWatchTime, fsLongestGap, fsRecoveryAt;
@property uint64_t fsCompletedFrames, fsLastUnderruns;
@property NSUInteger fsStallCount, fsRecoveryAttempts, fsRecoverySuccesses, fsRecoveryGeneration;
@property BOOL fsRecoveryPending, fsStallActive, fsWasStalled, fsManualRecovery;
@property(nonatomic,strong) NSMutableArray<NSString *> *fsRecoveryReasons;
@property BOOL fsFirstFrameReady, fsDeadlineMode, fsProfileEnabled;
@property(nonatomic,strong) NSDictionary *fsProfile;
@property double fsEngineBeginAt, fsGPUReadyAt;
@property(nonatomic,strong) id fsSeekObserver;
@property BOOL fsResumeConfirmed;
@property NSUInteger fsSampleSequence;
@property(nonatomic,copy) NSString *playbackFailure;
@property(nonatomic,strong) UIView *surface;
@property BOOL resumeRequested;
@property BOOL paused;
@property(nonatomic,strong) NSTimer *timer;
@property(nonatomic,strong) NSDate *started;
@property(nonatomic,strong) SLAudioSampler *audioSampler;
@property BOOL ready;
@property BOOL seeking;
@property(nonatomic, readwrite) NSUInteger seekSequence;
@property BOOL seekPending;
@property double seekTarget;
@property double seekExpires;
@property double fsIssuedTarget;
@property double seekConfirmedAt;
@property double seekConfirmedTime;
@property BOOL closed;
@property BOOL applePositioned;
@property(nonatomic,strong) id appleEnded;
@property double savedTime;
@property double savedDuration;
@property(nonatomic,strong) NSDictionary *finalDiagnostics;
@property(nonatomic,strong) SLPlaybackChrome *chrome;
@property double lastBridgeUpdate;
@property NSUInteger progressMessages;
@property NSInteger fsLostAtReady;
@property(nonatomic,strong) SLRangeProbe *probe;
@property(nonatomic,copy) NSString *routeReason;
@property(nonatomic,copy) NSString *fallbackReason;
@property double startupStarted;
@property double startupSeconds;
@property NSUInteger saverChanges;
@property BOOL saverEnabledNow;
@property double bufferingSince;
@property double bufferingDuration;
@property double earlyBufferDuration;
@property BOOL earlyBuffer;
@property double readyAt;
@property double observedAppleFPS;
@property NSUInteger bufferingEvents;
@property NSInteger appleDroppedAtReady;
@property(nonatomic,copy) NSString *observedAppleCodec;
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

    self.surface = [UIView new];
    self.surface.userInteractionEnabled = NO;
    [self.view addSubview:self.surface];
    if (!self.chrome) self.chrome = [[SLPlaybackChrome alloc] initWithFrame:self.view.bounds];
    self.chrome.frame = self.view.bounds;
    self.chrome.autoresizingMask = UIViewAutoresizingFlexibleWidth | UIViewAutoresizingFlexibleHeight;
    [self.view addSubview:self.chrome];
    __weak SLPlayer *weakSelf = self;
    self.chrome.action = ^(NSString *name, id value) {
        SLPlayer *player = weakSelf;
        if (!player) return;
        if ([name isEqual:@"seek"] && !player.closed) {
            [player seekTo:[value doubleValue] sequence:player.seekSequence+1];
        } else if (player.interfaceAction) {
            if ([name isEqual:@"togglePlayback"]) {
                if (player.ready && !player.closed) player.interfaceAction(player.paused ? @"resume" : @"pause", nil);
            } else player.interfaceAction(name,value);
        }
    };
}

- (double)confirmedTime {
    return self.ready && !self.seekPending ? self.savedTime : -1;
}

- (void)reuseLoadingInterfaceFrom:(SLPlayer *)preflight {
    if (!preflight || preflight.started || self.isViewLoaded) return;
    self.chrome = preflight.chrome;
    preflight.chrome = nil;
    [self.chrome removeFromSuperview];
    [self.chrome clearMenu];
}

- (void)updateInterface:(NSDictionary *)payload {
    if ([payload[@"configuration"] isKindOfClass:NSDictionary.class]) {
        NSDictionary *configuration=payload[@"configuration"];
        self.saverEnabledNow=!self.localPlayback&&[configuration[@"batterySaver"] boolValue];
        [self.chrome configure:configuration];
    }
    if ([payload[@"saverChanged"] boolValue]) {
        self.saverEnabledNow=!self.localPlayback&&[payload[@"batterySaver"] boolValue];
        self.saverChanges++;
        self.saverRelaxed=self.saverRelaxed||[payload[@"relaxed"] boolValue];
        [self.chrome updateBatterySaver:[payload[@"batterySaver"] boolValue] announce:YES];
    }
    if ([payload[@"captions"] isKindOfClass:NSDictionary.class]) {
        NSDictionary *model = payload[@"captions"];
        [self.chrome setCaptionModel:model];
        self.fs.currentSubtitleExtraDelay = [model[@"delay"] floatValue];
        [self.nativeMKV setSubtitleDelay:[model[@"delay"] doubleValue]];
    }
    if ([payload[@"menu"] isKindOfClass:NSDictionary.class]) [self.chrome showMenu:payload[@"menu"]];
    if ([payload[@"dismissMenu"] boolValue]) [self.chrome clearMenu];
}

- (BOOL)prefersStatusBarHidden { return YES; }

- (void)viewDidLayoutSubviews {
    [super viewDidLayoutSubviews];
    CGSize size = self.view.bounds.size;
    BOOL portrait = size.width < size.height;
    self.surface.transform = CGAffineTransformIdentity;
    self.surface.bounds = CGRectMake(0, 0, portrait ? size.height : size.width, portrait ? size.width : size.height);
    self.surface.center = CGPointMake(size.width / 2, size.height / 2);
    self.surface.transform = portrait ? CGAffineTransformMakeRotation(M_PI_2) : CGAffineTransformIdentity;
    [CATransaction begin];
    [CATransaction setDisableActions:YES];
    self.appleLayer.frame = self.surface.bounds;
    self.nativeMKV.layer.frame = self.surface.bounds;
    [CATransaction commit];
}

- (void)start {
    if (self.started || self.probe || self.closed) return;
    AVAudioSession *audio = AVAudioSession.sharedInstance;
    [audio setCategory:AVAudioSessionCategoryPlayback mode:AVAudioSessionModeMoviePlayback options:0 error:NULL];
    [audio setActive:YES error:NULL];
    self.startupStarted=NSProcessInfo.processInfo.systemUptime;
    if (self.url.isFileURL) {
        NSFileHandle *file = [NSFileHandle fileHandleForReadingFromURL:self.url error:NULL];
        NSData *bytes = [file readDataOfLength:64];
        [file closeFile];
        [self routeContainer:SLDetectContainer(bytes.bytes,bytes.length)];
    } else if (!self.format.length || [self.format isEqual:@"unknown"]) {
        self.probe=[SLRangeProbe new];
        __weak SLPlayer *weakSelf=self;
        [self.probe start:self.url completion:^(SLContainer container) {
            SLPlayer *player=weakSelf;
            player.probe=nil;
            [player routeContainer:container];
        }];
    } else [self routeContainer:SLContainerUnknown];
}

- (void)routeContainer:(SLContainer)container {
    if (self.closed) return;
    if (container==SLContainerEBML) {
        self.format=@"mkv";
        self.routeReason=@"EBML container detected; retain embedded tracks";
    } else if(container==SLContainerISO) {
        self.format=@"mp4";
        self.routeReason=@"ISO media header; AVPlayer checks stream compatibility";
    } else if(container==SLContainerHLS) {
        self.format=@"hls";
        self.routeReason=@"HLS playlist header";
    } else if([self.format isEqual:@"mkv"]) self.routeReason=@"Matroska source hint; retain embedded tracks";
    else self.routeReason=@"AVPlayer compatibility trial";
    if ((self.batterySaverAtStart||self.saverEnabledNow) && ![self.format isEqual:@"mp4"]) {
        self.saverRejected=YES;
        self.fallbackReason=@"Battery Saver rejected the detected container";
        [self finish:@"failed"];
        return;
    }
    if ([self.format isEqualToString:@"mkv"]) {
        if ([NSUserDefaults.standardUserDefaults boolForKey:@"labCompressedMKV"]) [self startNativeMKV];
        else [self startFS];
    } else [self startApple];
    if (!self.closed) [self scheduleTick:0.4];
}

- (void)scheduleTick:(NSTimeInterval)interval {
    if (self.timer.valid && self.timer.timeInterval == interval) return;
    [self.timer invalidate];
    __weak SLPlayer *weakSelf = self;
    self.timer = [NSTimer scheduledTimerWithTimeInterval:interval repeats:YES block:^(NSTimer *timer) {
        [weakSelf tick];
    }];
    self.timer.tolerance = interval * 0.125;
}

- (void)startApple {
    self.started = [NSDate date];
    self.apple = [AVPlayer playerWithURL:self.url];
    self.appleLayer = [AVPlayerLayer playerLayerWithPlayer:self.apple];
    self.appleLayer.videoGravity = AVLayerVideoGravityResizeAspect;
    self.appleLayer.frame = self.surface.bounds;
    [self.surface.layer addSublayer:self.appleLayer];
    __weak SLPlayer *weakSelf = self;
    self.appleEnded = [NSNotificationCenter.defaultCenter addObserverForName:AVPlayerItemDidPlayToEndTimeNotification
        object:self.apple.currentItem queue:NSOperationQueue.mainQueue usingBlock:^(NSNotification *note) {
            SLPlayer *player = weakSelf;
            if (!player) return;
            [player tick];
            [player finish:@"ended"];
        }];
    if (self.offset <= 0) {
        self.applePositioned = YES;
        [self.apple play];
    }
}

- (void)removeApple {
    [self cancelAudioSample];
    if (self.appleEnded) [NSNotificationCenter.defaultCenter removeObserver:self.appleEnded];
    self.appleEnded = nil;
    [self.apple pause];
    self.appleLayer.player = nil;
    [self.appleLayer removeFromSuperlayer];
    self.appleLayer = nil;
    self.apple = nil;
}

- (void)startNativeMKV {
    self.started = [NSDate date];
    self.nativeMKV = SLCreateNativeMKV();
    __weak SLPlayer *weakSelf = self;
    self.nativeMKV.captionChanged = ^(NSString *text) { [weakSelf.chrome setEmbeddedCaption:text]; };
    self.nativeMKV.layer.frame = self.surface.bounds;
    [self.surface.layer addSublayer:self.nativeMKV.layer];
    self.fsProfileEnabled = [NSUserDefaults.standardUserDefaults boolForKey:@"labProfileThreads"];
    self.fsProfileLight = [NSUserDefaults.standardUserDefaults boolForKey:@"labProfileLight"];
    FSLabSetOperationProfiling(0);
    [self.nativeMKV setPaused:self.paused];
    [self.nativeMKV open:self.url offset:self.offset];
}

- (void)startFS {
    self.started = [NSDate date];
    FSLabSetOperationProfiling(0);
    FSLabResetCounters();
    self.fsEngineBeginAt = NSProcessInfo.processInfo.systemUptime;
    self.fsDeadlineMode = ![NSUserDefaults.standardUserDefaults boolForKey:@"labLegacyScheduler"];
    self.fsProfileEnabled = [NSUserDefaults.standardUserDefaults boolForKey:@"labProfileThreads"];
    self.fsProfileLight = [NSUserDefaults.standardUserDefaults boolForKey:@"labProfileLight"];
    FSLabSetDeadlineMode(self.fsDeadlineMode);
    self.fsBuild4Comparison = [NSUserDefaults.standardUserDefaults boolForKey:@"labBuild4Comparison"];
    FSLabSetPacketCache(!self.fsBuild4Comparison);
    self.fsNativePresentation = ![[NSUserDefaults.standardUserDefaults objectForKey:@"labNativePresentation"] isEqual:@NO];
    FSLabSetNativePresentation(self.fsNativePresentation);
    self.fsRecoveryReasons = [NSMutableArray array];
    FSLabStartupStage(@"attempt", self.localPlayback ? @"Local MKV" : @"Streaming MKV");
    if (!VTIsHardwareDecodeSupported(kCMVideoCodecType_H264)) {
        self.playbackFailure = @"H.264 VideoToolbox hardware decoding is unavailable";
        [self finish:@"failed"];
        return;
    }
    @try {
        FSOptions *options = [FSOptions optionsByDefault];
        [options setPlayerOptionIntValue:1 forKey:@"videotoolbox_hwaccel"];
        [options setPlayerOptionIntValue:0 forKey:@"copy_hw_frame"];
        [options setPlayerOptionIntValue:-1 forKey:@"max-fps"];
        [options setPlayerOptionIntValue:1 forKey:@"enable-accurate-seek"];
        [options setPlayerOptionIntValue:250 forKey:@"first-high-water-mark-ms"];
        [options setPlayerOptionIntValue:700 forKey:@"next-high-water-mark-ms"];
        [options setPlayerOptionIntValue:1800 forKey:@"last-high-water-mark-ms"];
        options.automaticallySetupAudioSession = NO;
        [options setFormatOptionIntValue:1 forKey:@"tls_verify"];
        NSString *roots = [NSBundle.mainBundle pathForResource:@"media-roots" ofType:@"pem" inDirectory:@"Licenses"];
        if (roots.length) [options setFormatOptionValue:roots forKey:@"ca_file"];
        self.fs = [[FSPlayer alloc] initWithContent:self.url.absoluteString options:options];
        if (!self.fs || !self.fs.view) {
            self.playbackFailure = @"FSPlayer could not create a Metal renderer";
            [self finish:@"failed"];
            return;
        }
        self.fs.shouldShowHudView = NO;
        self.fs.scalingMode = FSScalingModeAspectFit;
        self.fs.shouldAutoplay = YES;
        [self.fs autoResumeOnForeground:YES];
        self.fs.view.frame = self.surface.bounds;
        self.fs.view.autoresizingMask = UIViewAutoresizingFlexibleWidth | UIViewAutoresizingFlexibleHeight;
        [self.fs enableAccurateSeek:YES];
        __weak SLPlayer *weakSelf = self;
        self.fsRendererFailure = [NSNotificationCenter.defaultCenter addObserverForName:@"FSLabRendererFailure"
            object:self.fs.view queue:NSOperationQueue.mainQueue usingBlock:^(NSNotification *note) {
            dispatch_async(dispatch_get_main_queue(), ^{
                SLPlayer *player = weakSelf;
                if (!player || player.closed || note.object != player.fs.view) return;
                player.playbackFailure = note.userInfo[@"reason"] ?: @"Metal rendering failed";
                [player finish:@"failed"];
            });
        }];
        self.fsFirstFrameObserver = [NSNotificationCenter.defaultCenter addObserverForName:@"FSLabFirstFrameReady"
            object:self.fs.view queue:NSOperationQueue.mainQueue usingBlock:^(NSNotification *note) {
            SLPlayer *player = weakSelf;
            if (player && !player.closed) {
                player.fsFirstFrameReady = YES;
                if (player.fsGPUReadyAt <= 0) player.fsGPUReadyAt = NSProcessInfo.processInfo.systemUptime;
                if (!player.ready) [player tick];
            }
        }];
        self.fsBufferObserver = [NSNotificationCenter.defaultCenter addObserverForName:FSPlayerLoadStateDidChangeNotification
            object:self.fs queue:NSOperationQueue.mainQueue usingBlock:^(NSNotification *note) {
            SLPlayer *player = weakSelf;
            if (!player || player.closed || player.fs.isSeekBuffering) return;
            double now = NSProcessInfo.processInfo.systemUptime;
            if ((player.fs.loadState & FSPlayerLoadStateStalled) != 0) {
                if (!player.fsBufferStarted) {
                    player.fsBufferStarted = now;
                    player.fsEngineBufferEvents++;
                }
            } else if (player.fsBufferStarted > 0) {
                player.fsEngineBufferSeconds += now - player.fsBufferStarted;
                player.fsBufferStarted = 0;
            }
        }];
        self.fsFinished = [NSNotificationCenter.defaultCenter addObserverForName:FSPlayerDidFinishNotification
            object:self.fs queue:NSOperationQueue.mainQueue usingBlock:^(NSNotification *note) {
            dispatch_async(dispatch_get_main_queue(), ^{
                SLPlayer *player = weakSelf;
                if (!player || player.closed || player.fs != note.object) return;
                NSInteger reason = [note.userInfo[FSPlayerDidFinishReasonUserInfoKey] integerValue];
                if (reason == FSFinishReasonPlaybackEnded && player.ready) [player finish:@"ended"];
                else if (reason == FSFinishReasonPlaybackError) {
                    NSString *message = note.userInfo[@"msg"];
                    int code = [note.userInfo[@"code"] intValue];
                    player.playbackFailure = code == -ENOTSUP ?
                        @"FSPlayer requires hardware-decoded H.264 for MKV" :
                        [NSString stringWithFormat:@"FSPlayer: %@", message ?: @"Playback error"];
                    [player finish:@"failed"];
                }
            });
        }];
        self.fsPreparedObserver = [NSNotificationCenter.defaultCenter addObserverForName:FSPlayerIsPreparedToPlayNotification
            object:self.fs queue:NSOperationQueue.mainQueue usingBlock:^(NSNotification *note) {
            // Let FFPlayer complete PREPARED delivery before submitting a seek.
            dispatch_async(dispatch_get_main_queue(), ^{
                SLPlayer *player = weakSelf;
                if (!player || player.closed || player.ready || player.resumeRequested ||
                    player.fsBuild4Comparison || player.fs != note.object || player.fs.duration <= 0) return;
                double target = MSResumePosition(player.offset, player.fs.duration);
                if (target > 0) {
                    player.resumeRequested = YES;
                    player.fsResumeIssuedAt = NSProcessInfo.processInfo.systemUptime;
                    player.fs.currentPlaybackTime = target;
                }
            });
        }];
        self.fsSeekObserver = [NSNotificationCenter.defaultCenter addObserverForName:FSPlayerAccurateSeekCompleteNotification
            object:self.fs queue:NSOperationQueue.mainQueue usingBlock:^(NSNotification *note) {
            SLPlayer *player = weakSelf;
            if (!player || player.closed || player.fs != note.object) return;
            double position = [note.userInfo[FSPlayerDidAccurateSeekCompleteCurPos] doubleValue] / 1000;
            if (!player.ready && player.resumeRequested) {
                if (fabs(position - MSResumePosition(player.offset, player.fs.duration)) <= 2)
                {
                    player.fsResumeConfirmed = YES;
                    player.fsResumeConfirmedAt = NSProcessInfo.processInfo.systemUptime;
                    dispatch_async(dispatch_get_main_queue(), ^{
                        if (!player.closed && !player.ready) [player tick];
                    });
                }
            } else if (player.seekPending && fabs(position - player.fsIssuedTarget) <= 2) {
                if (player.fsIssuedTarget != player.seekTarget) [player issueFSSeek];
                else [player completeSeek:YES time:position];
            }
        }];
        [self.surface addSubview:self.fs.view];
        FSLabStartupStage(@"demux-start", @"Preparing FSPlayer");
        [self.fs prepareToPlay];
        if (self.offset > 0) self.fs.playbackVolume = 0;
    } @catch (NSException *exception) {
        self.playbackFailure = [NSString stringWithFormat:@"FSPlayer startup %@: %@", exception.name, exception.reason];
        [self finish:@"failed"];
    }
}

- (BOOL)fsVideoToolboxOutput {
    return [self.fs.monitor.vdecoder hasPrefix:@"avcodec-hw "];
}

- (void)setPlaybackPaused:(BOOL)paused {
    if (self.fs && paused && self.fsStallActive) self.fsManualRecovery = YES;
    self.fsRecoveryGeneration++;
    self.fsLastPresentation = 0;
    self.fsRecoveryPending = NO;
    self.paused = paused;
    [self.chrome setPlaying:!paused];
    if (self.ready && paused && !self.seekPending) [self.timer invalidate];
    else [self scheduleTick:0.4];
    [self.nativeMKV setPaused:paused];
    if (paused) {
        [self.fs pause];
        [self.apple pause];
    } else {
        [self.fs play];
        [self.apple play];
    }
}

- (void)completeSeek:(BOOL)confirmed time:(double)time {
    if (!self.seekPending || self.closed) return;
    self.seekPending = NO;
    if (confirmed && isfinite(time) && time >= 0) {
        self.savedTime = time;
        self.seekConfirmedAt = NSProcessInfo.processInfo.systemUptime;
        self.seekConfirmedTime = time;
    }
    self.report(confirmed ? @"seeked" : @"seekFailed", self.savedTime, self.savedDuration);
    [self.chrome updateTime:self.savedTime duration:self.savedDuration confirmed:YES];
    if (self.paused) [self.timer invalidate];
}

- (void)seekTo:(double)time sequence:(NSUInteger)sequence {
    if (!self.ready || self.closed || sequence <= self.seekSequence || !isfinite(time)) return;
    self.fsRecoveryGeneration++;
    self.fsLastPresentation = 0;
    self.fsRecoveryPending = NO;
    BOOL pending = self.seekPending;
    self.seekSequence = sequence;
    self.seekPending = YES;
    if (self.savedDuration <= 0 || (!self.nativeMKV && !self.apple && !self.fs.isPreparedToPlay)) {
        [self completeSeek:NO time:0];
        return;
    }
    self.seekTarget = fmin(self.savedDuration, fmax(0, time));
    [self scheduleTick:0.4];
    if (self.fs) {
        if (!pending) [self issueFSSeek];
        return;
    }
    self.seekExpires = NSProcessInfo.processInfo.systemUptime + 12;
    if (self.nativeMKV) {
        self.nativeSeekDispatched = NO;
        __weak SLPlayer *weakSelf = self;
        [self.nativeMKV seek:self.seekTarget completion:^(BOOL success) {
            SLPlayer *player = weakSelf;
            if (!player || player.closed || player.seekSequence != sequence || !player.seekPending) return;
            if (!success) [player completeSeek:NO time:0];
            else player.nativeSeekDispatched = YES;
        }];
        return;
    }
    AVPlayer *engine = self.apple;
    [engine.currentItem cancelPendingSeeks];
    __weak SLPlayer *weakSelf = self;
    [engine seekToTime:CMTimeMakeWithSeconds(self.seekTarget, 1000)
         toleranceBefore:kCMTimeZero toleranceAfter:kCMTimeZero completionHandler:^(BOOL finished) {
        dispatch_async(dispatch_get_main_queue(), ^{
            SLPlayer *player = weakSelf;
            if (!player || player.closed || player.seekSequence != sequence || !player.seekPending) return;
            [player completeSeek:finished time:CMTimeGetSeconds(engine.currentTime)];
        });
    }];
}

- (void)issueFSSeek {
    self.fsIssuedTarget = self.seekTarget;
    self.seekExpires = NSProcessInfo.processInfo.systemUptime + 10;
    self.fs.currentPlaybackTime = self.fsIssuedTarget;
}

- (NSArray<NSDictionary *> *)fsTracks:(NSString *)type selected:(NSDictionary *)selected {
    if (!self.ready || !self.fs) return @[];
    NSArray *streams = self.fs.monitor.mediaMeta[FS_KEY_STREAMS];
    NSMutableArray<NSDictionary *> *tracks = [NSMutableArray array];
    for (NSDictionary *stream in streams) {
        if (![stream[FS_KEY_STREAM_TYPE] isEqual:type]) continue;
        id index = stream[FS_KEY_STREAM_IDX];
        if (![index respondsToSelector:@selector(integerValue)] || [index integerValue] < 0) continue;
        NSNumber *identifier = @([index integerValue]);
        id selectedIndex = selected[FS_KEY_STREAM_IDX];
        NSString *name = stream[FS_KEY_TITLE];
        if (!name.length) name = stream[FS_KEY_LANGUAGE];
        if (!name.length) name = stream[FS_KEY_CODEC_NAME];
        [tracks addObject:@{@"id":identifier, @"name":name.length ? name :
            [NSString stringWithFormat:@"Track %lu", (unsigned long)tracks.count + 1],
            @"selected":@(selectedIndex && [selectedIndex integerValue] == identifier.integerValue)}];
    }
    return tracks;
}

- (NSArray<NSDictionary *> *)embeddedSubtitleTracks {
    if (self.nativeMKV) return self.nativeMKV.subtitleTracks ?: @[];
    return [self fsTracks:FS_VAL_TYPE__SUBTITLE selected:self.fs.monitor.subtitleMeta];
}

- (void)selectEmbeddedSubtitle:(NSInteger)identifier {
    if (self.nativeMKV) { [self.nativeMKV selectSubtitle:identifier]; return; }
    if (!self.ready || !self.fs) return;
    if (identifier == -1) {
        [self.fs closeCurrentStream:FS_VAL_TYPE__SUBTITLE];
        return;
    }
    for (NSDictionary *track in [self embeddedSubtitleTracks])
        if ([track[@"id"] integerValue] == identifier) {
            [self.fs exchangeSelectedStream:(int)identifier];
            return;
        }
}

- (NSArray<NSDictionary *> *)fsAudioTracks {
    return [self fsTracks:FS_VAL_TYPE__AUDIO selected:self.fs.monitor.audioMeta];
}

- (void)loadAudioTracks:(void (^)(NSArray<NSDictionary *> *))completion {
    if (!self.ready || self.closed) { completion(@[]); return; }
    if (self.nativeMKV) { completion(self.nativeMKV.audioTracks ?: @[]); return; }
    if (self.fs) { completion([self fsAudioTracks]); return; }
    AVPlayerItem *item = self.apple.currentItem;
    if (!item) { completion(@[]); return; }
    AVAsset *asset = item.asset;
    [asset loadValuesAsynchronouslyForKeys:@[@"availableMediaCharacteristicsWithMediaSelectionOptions"] completionHandler:^{
        dispatch_async(dispatch_get_main_queue(), ^{
            if (self.closed || item != self.apple.currentItem) { completion(@[]); return; }
            AVMediaSelectionGroup *group = [asset mediaSelectionGroupForMediaCharacteristic:AVMediaCharacteristicAudible];
            if (!group) { completion(@[]); return; }
            AVMediaSelectionOption *selected = [item.currentMediaSelection selectedMediaOptionInMediaSelectionGroup:group];
            NSMutableArray<NSDictionary *> *tracks = [NSMutableArray array];
            [group.options enumerateObjectsUsingBlock:^(AVMediaSelectionOption *option, NSUInteger index, BOOL *stop) {
                [tracks addObject:@{@"id":@(index), @"name":option.displayName ?: @"Audio track",
                                    @"selected":@([option isEqual:selected])}];
            }];
            completion(tracks);
        });
    }];
}

- (void)selectAudioTrack:(NSInteger)identifier {
    if (!self.ready || self.closed || identifier < 0) return;
    if (self.nativeMKV) { [self.nativeMKV selectAudio:identifier]; return; }
    if (self.fs) {
        for (NSDictionary *track in [self fsAudioTracks]) {
            if ([track[@"id"] integerValue] == identifier) {
                [self.fs exchangeSelectedStream:(int)identifier];
                return;
            }
        }
        return;
    }
    AVPlayerItem *item = self.apple.currentItem;
    AVMediaSelectionGroup *group = [item.asset mediaSelectionGroupForMediaCharacteristic:AVMediaCharacteristicAudible];
    if ((NSUInteger)identifier >= group.options.count) return;
    [self cancelAudioSample];
    [item selectMediaOption:group.options[(NSUInteger)identifier] inMediaSelectionGroup:group];
}

- (void)sampleAudio:(SLAudioSampleResult)result {
    if (self.ready && self.fs && !self.paused) {
        [self cancelAudioSample];
        NSUInteger sequence = self.fsSampleSequence;
        double start = self.savedTime;
        NSMutableData *sampleBins = [NSMutableData dataWithLength:200 * sizeof(double)];
        double *bins = sampleBins.mutableBytes;
        __block unsigned count = 0, frames = 0;
        __block double energy = 0;
        __weak SLPlayer *weakSelf = self;
        self.fs.audioSamplesCallback = ^(int16_t *samples, int bytes, int sampleRate, int channels) {
            if (!samples || bytes <= 0 || sampleRate < 1000 || channels < 1 || count >= 200) return;
            unsigned binSize = (unsigned)sampleRate / 10;
            unsigned available = (unsigned)bytes / (sizeof(int16_t) * (unsigned)channels);
            for (unsigned frame = 0; frame < available && count < 200; ++frame) {
                double value = samples[frame * (unsigned)channels + (channels >= 3 ? 2 : 0)] / 32768.0;
                energy += value * value;
                if (++frames == binSize) {
                    bins[count++] = sqrt(energy / binSize);
                    energy = 0;
                    frames = 0;
                }
            }
            if (count == 200) dispatch_async(dispatch_get_main_queue(), ^{
                SLPlayer *player = weakSelf;
                if (!player || player.fsSampleSequence != sequence || player.closed) return;
                [player cancelAudioSample];
                NSMutableArray *levels = [NSMutableArray arrayWithCapacity:200];
                const double *values = sampleBins.bytes;
                for (unsigned i = 0; i < 200; ++i) [levels addObject:@(values[i])];
                result(start, levels);
            });
        };
        dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 32 * NSEC_PER_SEC), dispatch_get_main_queue(), ^{
            SLPlayer *player = weakSelf;
            if (!player || player.fsSampleSequence != sequence || player.closed) return;
            [player cancelAudioSample];
            result(0, @[]);
        });
        return;
    }
    if (!self.ready || !self.apple.currentItem || self.paused) {
        result(0,@[]);
        return;
    }
    if (!self.audioSampler) self.audioSampler = [SLAudioSampler new];
    [self.audioSampler startWithItem:self.apple.currentItem result:result];
}

- (void)cancelAudioSample {
    self.fsSampleSequence++;
    if (self.fs.audioSamplesCallback) self.fs.audioSamplesCallback = nil;
    [self.audioSampler cancel];
}

static NSString *SLCodecLabel(uint32_t code, BOOL littleEndian);

- (NSInteger)appleDroppedFrames {
    NSInteger total=0;
    BOOL available=NO;
    for (AVPlayerItemAccessLogEvent *event in self.apple.currentItem.accessLog.events) {
        if (event.numberOfDroppedVideoFrames < 0) continue;
        available=YES;
        total+=event.numberOfDroppedVideoFrames;
    }
    return available?total:-1;
}

- (void)readAppleCodec {
    AVAsset *asset=self.apple.currentItem.asset;
    if (!asset) return;
    __weak SLPlayer *weakSelf=self;
    [asset loadValuesAsynchronouslyForKeys:@[@"tracks"] completionHandler:^{
        if ([asset statusOfValueForKey:@"tracks" error:NULL]!=AVKeyValueStatusLoaded) return;
        AVAssetTrack *track=[asset tracksWithMediaType:AVMediaTypeVideo].firstObject;
        [track loadValuesAsynchronouslyForKeys:@[@"formatDescriptions",@"nominalFrameRate"] completionHandler:^{
            if ([track statusOfValueForKey:@"formatDescriptions" error:NULL]!=AVKeyValueStatusLoaded) return;
            id format=track.formatDescriptions.firstObject;
            if(!format)return;
            NSString *codec=SLCodecLabel(CMFormatDescriptionGetMediaSubType((__bridge CMFormatDescriptionRef)format),NO);
            dispatch_async(dispatch_get_main_queue(),^{
                SLPlayer *player=weakSelf;
                if (player.apple.currentItem.asset==asset && !player.closed) {
                    player.observedAppleCodec=codec;
                    if ([track statusOfValueForKey:@"nominalFrameRate" error:NULL]==AVKeyValueStatusLoaded)
                        player.observedAppleFPS=track.nominalFrameRate;
                }
            });
        }];
    }];
}

- (void)trackBuffering:(BOOL)buffering uptime:(double)uptime {
    if (buffering && self.bufferingSince<=0) {
        self.bufferingSince=uptime;
        self.earlyBuffer=uptime-self.readyAt<10;
        self.bufferingEvents++;
        self.report(@"bufferStart",self.savedTime,self.savedDuration);
    } else if (!buffering && self.bufferingSince>0) {
        double seconds=MAX(0,uptime-self.bufferingSince);
        self.bufferingDuration+=seconds;
        if(self.earlyBuffer) self.earlyBufferDuration+=seconds;
        self.bufferingSince=0;
        self.report(@"bufferEnd",self.savedTime,self.savedDuration);
    }
}

static NSDictionary *SLThreadCPUSnapshot(void) {
    thread_act_array_t threads = NULL;
    mach_msg_type_number_t count = 0;
    if (task_threads(mach_task_self(), &threads, &count) != KERN_SUCCESS) return @{};
    NSMutableDictionary *snapshot = [NSMutableDictionary dictionary];
    for (mach_msg_type_number_t i = 0; i < count; i++) {
        thread_basic_info_data_t basic = {0};
        thread_identifier_info_data_t identity = {0};
        mach_msg_type_number_t basicCount = THREAD_BASIC_INFO_COUNT, idCount = THREAD_IDENTIFIER_INFO_COUNT;
        if (thread_info(threads[i], THREAD_BASIC_INFO, (thread_info_t)&basic, &basicCount) == KERN_SUCCESS &&
            thread_info(threads[i], THREAD_IDENTIFIER_INFO, (thread_info_t)&identity, &idCount) == KERN_SUCCESS) {
            char name[64] = {0};
            pthread_t thread = pthread_from_mach_thread_np(threads[i]);
            if (thread) pthread_getname_np(thread, name, sizeof(name));
            if (threads[i] == pthread_mach_thread_np(pthread_self()))
                snprintf(name, sizeof(name), "main/UI");
            snapshot[@(identity.thread_id)] = @{
                @"name": [NSString stringWithUTF8String:name] ?: @"",
                @"cpu": @(basic.user_time.seconds + basic.system_time.seconds +
                          (basic.user_time.microseconds + basic.system_time.microseconds)/1e6)};
        }
        mach_port_deallocate(mach_task_self(), threads[i]);
    }
    vm_deallocate(mach_task_self(), (vm_address_t)threads, count * sizeof(thread_t));
    return snapshot;
}

static double SLProcessCPUSeconds(void) {
    struct rusage usage = {0};
    if (getrusage(RUSAGE_SELF, &usage) != 0) return -1;
    return usage.ru_utime.tv_sec + usage.ru_stime.tv_sec +
        (usage.ru_utime.tv_usec + usage.ru_stime.tv_usec) / 1e6;
}
static NSString *SLThreadSubsystem(NSString *name) {
    if ([name isEqual:@"main/UI"]) return @"App main / UIKit / Metal submission";
    if ([name isEqual:@"ff_read"]) return @"Demux / input / packet delivery";
    if ([name isEqual:@"ff_vout"]) return @"Video scheduling";
    if ([name hasPrefix:@"ff_video"] || [name hasPrefix:@"av:h264"]) return @"Video decode pipeline";
    if ([name hasPrefix:@"ff_audio"] || [name hasPrefix:@"CoreAudio"]) return @"Audio pipeline";
    return @"Unattributed";
}

- (void)startLabLightProfile {
    double began = NSProcessInfo.processInfo.systemUptime;
    double cpuStart = SLProcessCPUSeconds();
    NSDictionary *start = FSLabPipelineCounters();
    __weak SLPlayer *weakSelf = self;
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 75 * NSEC_PER_SEC), dispatch_get_main_queue(), ^{
        SLPlayer *player = weakSelf;
        if (!player || player.closed || !player.ready) return;
        double end = SLProcessCPUSeconds();
        double wall = NSProcessInfo.processInfo.systemUptime-began;
        NSMutableDictionary *deltas = [NSMutableDictionary dictionary];
        NSDictionary *finish = FSLabPipelineCounters();
        for (NSString *key in finish) {
            if ([key hasSuffix:@"MaxMs"] || [key hasSuffix:@"HighWater"]) continue;
            double delta = [finish[key] doubleValue] - [start[key] doubleValue];
            if (delta >= 0) deltas[key] = @(delta);
        }
        NSMutableDictionary *report = [@{@"wallSeconds":@(wall), @"operationDeltas":deltas} mutableCopy];
        if (cpuStart >= 0 && end >= cpuStart && wall > 0) {
            report[@"processCPUSeconds"] = @(end-cpuStart);
            report[@"processPercentOneCore"] = @(100*(end-cpuStart)/wall);
        }
        player.fsProfile = report;
    });
}

- (void)startLabThreadProfile {
    FSLabSetOperationProfiling(1);
    const char *profileQueue = dispatch_queue_get_label(DISPATCH_CURRENT_QUEUE_LABEL);
    NSString *queueLabel = profileQueue ? ([NSString stringWithUTF8String:profileQueue] ?: @"") : @"";
    double cpuStart = SLProcessCPUSeconds();
    NSDictionary *start = SLThreadCPUSnapshot();
    NSDictionary *countersStart = FSLabPipelineCounters();
    double began = NSProcessInfo.processInfo.systemUptime;
    __weak SLPlayer *weakSelf = self;
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 30 * NSEC_PER_SEC), dispatch_get_main_queue(), ^{
        SLPlayer *player = weakSelf;
        if (!player || player.closed || !player.ready) return;
        NSDictionary *operationProfile = FSLabOperationProfile();
        FSLabSetOperationProfiling(0);
        NSDictionary *end = SLThreadCPUSnapshot();
        double cpuEnd = SLProcessCPUSeconds();
        double wall = NSProcessInfo.processInfo.systemUptime-began;
        double matchedCPU = 0, unattributedCPU = 0;
        NSMutableArray *rows = [NSMutableArray array];
        for (NSNumber *key in start) {
            NSDictionary *after = end[key];
            if (!after) continue;
            double delta = [after[@"cpu"] doubleValue] - [start[key][@"cpu"] doubleValue];
            if (delta >= 0) {
                matchedCPU += delta;
                NSString *subsystem = SLThreadSubsystem(after[@"name"]);
                if ([subsystem isEqual:@"Unattributed"]) unattributedCPU += delta;
                [rows addObject:@{@"id":key, @"name":after[@"name"], @"cpuSeconds":@(delta),
                    @"percentOneCore":@(100*delta/wall), @"subsystem":subsystem}];
            }
        }
        NSMutableDictionary *deltas = [NSMutableDictionary dictionary];
        NSDictionary *countersEnd = FSLabPipelineCounters();
        for (NSString *key in countersEnd) {
            // Maxima and high-water marks are not additive interval counters.
            if ([key hasSuffix:@"MaxMs"] || [key hasSuffix:@"HighWater"]) continue;
            double elapsed = [countersEnd[key] doubleValue] - [countersStart[key] doubleValue];
            if (elapsed >= 0) deltas[key] = @(elapsed);
        }
        NSMutableDictionary *report = [@{@"wallSeconds":@(wall), @"survivingThreadCPUSeconds":@(matchedCPU),
            @"unattributedMatchedCPUSeconds":@(unattributedCPU),
            @"profileQueueLabel":queueLabel, @"sampledOperations":operationProfile,
            @"survivingThreads":rows, @"operationDeltas":deltas} mutableCopy];
        if (cpuStart >= 0 && cpuEnd >= cpuStart) {
            report[@"processCPUSeconds"] = @(cpuEnd-cpuStart);
            report[@"processPercentOneCore"] = @(100*(cpuEnd-cpuStart)/wall);
            report[@"processMinusMatchedThreadCPUSeconds"] = @(cpuEnd-cpuStart-matchedCPU);
        }
        player.fsProfile = report;
    });
}

- (BOOL)watchFSPlaybackAt:(double)uptime time:(double)time networkWaiting:(BOOL)networkWaiting {
    if (self.paused || self.seekPending || UIApplication.sharedApplication.applicationState != UIApplicationStateActive) {
        self.fsRecoveryGeneration++;
        self.fsRecoveryPending = NO;
        self.fsLastPresentation = 0;
        self.fsStallActive = NO;
        return NO;
    }
    uint64_t completed = FSLabReadCounter(self.fsNativePresentation ? 23 : 3);
    if (!self.fsLastPresentation || completed != self.fsCompletedFrames) {
        if (self.fsStallActive) {
            self.fsLongestGap = MAX(self.fsLongestGap, uptime - self.fsLastPresentation);
            if (self.fsRecoveryPending) self.fsRecoverySuccesses++;
        }
        self.fsCompletedFrames = completed;
        self.fsLastPresentation = uptime;
        self.fsStallActive = NO;
        self.fsRecoveryPending = NO;
    }
    if (!self.fsLastClock || fabs(time - self.fsWatchTime) >= .05) {
        self.fsWatchTime = time;
        self.fsLastClock = uptime;
    }
    double presentationGap = uptime - self.fsLastPresentation;
    MSStallKind kind = MSClassifyStall(presentationGap, uptime - self.fsLastClock, networkWaiting);
    if (kind == MSStallNone) return NO;
    self.fsLongestGap = MAX(self.fsLongestGap, presentationGap);
    if (!self.fsStallActive) {
        self.fsStallCount++;
        self.fsStallActive = YES;
        self.fsWasStalled = YES;
    }
    if (MSCanRecoverStall(kind, presentationGap, uptime - self.fsRecoveryAt, (unsigned)self.fsRecoveryAttempts)) {
        uint64_t underruns = FSLabReadCounter(8);
        NSString *reason = kind == MSStallNetwork ? @"Buffering still active" :
            (kind == MSStallPresentation ? @"Clock advanced without GPU completion" :
            (underruns > self.fsLastUnderruns ? @"Presentation and clock stopped after audio underrun" :
                                                @"Presentation and clock stopped; cause unavailable"));
        self.fsLastUnderruns = underruns;
        [self.fsRecoveryReasons addObject:reason];
        self.fsRecoveryAttempts++;
        self.fsRecoveryAt = uptime;
        self.fsRecoveryPending = YES;
        NSUInteger generation = ++self.fsRecoveryGeneration;
        [self.fs pause];
        __weak SLPlayer *weakSelf = self;
        dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 150 * NSEC_PER_MSEC), dispatch_get_main_queue(), ^{
            SLPlayer *player = weakSelf;
            if (player && !player.closed && !player.paused && player.fsRecoveryGeneration == generation &&
                UIApplication.sharedApplication.applicationState == UIApplicationStateActive)
                [player.fs play];
        });
    }
    return YES;
}

- (void)tick {
    double time = self.nativeMKV ? self.nativeMKV.time : (self.fs ? self.fs.currentPlaybackTime : CMTimeGetSeconds(self.apple.currentTime));
    double duration = self.fs ?
        (self.ready && [self.format isEqual:@"mkv"] && self.savedDuration>0 ? self.savedDuration : self.fs.duration) : CMTimeGetSeconds(self.apple.currentItem.duration);
    if (self.nativeMKV) duration = self.nativeMKV.duration;
    BOOL expired = !self.ready && -self.started.timeIntervalSinceNow > 18;
    BOOL failed = self.fs ? self.fs.playbackSchedule == FSPlayerPlaybackScheduleError :
        self.apple.currentItem.status == AVPlayerItemStatusFailed;
    if (self.nativeMKV.failure) self.playbackFailure = self.nativeMKV.failure;
    if (failed || expired || self.nativeMKV.failure) {
        if (!self.playbackFailure) self.playbackFailure = self.fs ?
            (expired ? @"FSPlayer timed out waiting for H.264 VideoToolbox output" : @"FSPlayer playback failed") :
            (self.apple.currentItem.error.localizedDescription ?: @"AVPlayer startup timed out");
        [self finish:@"failed"];
        return;
    }
    if (!isfinite(duration) || duration <= 0) duration = 0;
    if (!isfinite(time) || time < 0) time = 0;
    if (!self.ready) {
        BOOL output = self.fs ? [self fsVideoToolboxOutput] && self.fsFirstFrameReady && time > 0 :
            self.apple.currentItem.status == AVPlayerItemStatusReadyToPlay;
        if (self.nativeMKV) output = self.nativeMKV.primed && self.nativeMKV.layer.status == AVQueuedSampleBufferRenderingStatusRendering;
        if (!output || self.seeking) return;
        // Wait for seekability and duration before restoring a saved position.
        if (self.offset >= 5 && (!duration || (self.fs && !self.fs.isPreparedToPlay))) return;
        double target = self.nativeMKV ? 0 : MSResumePosition(self.offset, duration);
        if (target > 0) {
            if (self.fs) {
                if (!self.fsResumeConfirmed) {
                    if (!self.seeking && !self.resumeRequested) {
                        self.resumeRequested = YES;
                        self.fsResumeIssuedAt = NSProcessInfo.processInfo.systemUptime;
                        if (self.fsNativePresentation) self.fsFirstFrameReady = NO;
                        self.fs.currentPlaybackTime = target;
                    }
                    return;
                }
            } else {
                self.seeking = YES;
                __weak SLPlayer *weakSelf = self;
                [self.apple seekToTime:CMTimeMakeWithSeconds(target, 1000) toleranceBefore:kCMTimeZero toleranceAfter:kCMTimeZero completionHandler:^(BOOL finished) {
                    dispatch_async(dispatch_get_main_queue(), ^{
                        SLPlayer *player = weakSelf;
                        if (!player || player.closed || !player.apple) return;
                        player.seeking = NO;
                        if (finished) {
                            player.applePositioned = YES;
                            player.offset = 0;
                            [player.apple play];
                        }
                    });
                }];
                return;
            }
        }
        self.fs.playbackVolume = 1;
        if (self.apple && !self.applePositioned) {
            self.applePositioned = YES;
            [self.apple play];
        }
        if (self.apple && time <= 0) return;
        self.ready = YES;
        if ((self.fs || self.nativeMKV) && self.fsProfileEnabled) [self startLabThreadProfile];
        else if ((self.fs || self.nativeMKV) && self.fsProfileLight) [self startLabLightProfile];
        self.readyAt=NSProcessInfo.processInfo.systemUptime;
        self.startupSeconds=self.readyAt-self.startupStarted;
        if (self.collectBatteryDiagnostics) {
            if (self.fs) self.fsLostAtReady=[self.fs dropFrameCount];
            else {
                self.appleDroppedAtReady=[self appleDroppedFrames];
                [self readAppleCodec];
            }
        }
        self.lastBridgeUpdate = NSProcessInfo.processInfo.systemUptime;
        [self selectEmbeddedSubtitle:-1];
        if (self.paused) [self setPlaybackPaused:YES];
        self.savedTime = time;
        self.savedDuration = duration;
        NSString *format=[self.format uppercaseString];
        NSString *active=self.fs ?
            (self.fsNativePresentation ? @"FSPlayer · Apple samples · VideoToolbox" : @"FSPlayer · Metal · VideoToolbox") :
            ([self.format isEqual:@"mp4"]?@"AVPlayer · Direct MP4":[@"AVPlayer · " stringByAppendingString:format.length?format:@"Direct playback"]);
        if (self.nativeMKV) active = @"Experimental MKV · Apple compressed samples";
        [self.chrome setEngineIndicator:active];
        if (self.nativeMKV) self.nativeArtworkDismissedMs = self.startupSeconds * 1000;
        [self.chrome setLoading:NO];
        [self.chrome setPlaying:!self.paused];
        [self.chrome updateTime:time duration:duration confirmed:YES];
        self.report(@"ready", time, duration);
    }
    if (!self.seekPending && self.nativeMKV.ended) {
        self.savedTime = time;
        [self finish:@"ended"];
        return;
    }
    double uptime = NSProcessInfo.processInfo.systemUptime;
    BOOL waiting=self.fs ? (self.fs.loadState & FSPlayerLoadStateStalled) != 0 :
        self.apple.timeControlStatus==AVPlayerTimeControlStatusWaitingToPlayAtSpecifiedRate;
    BOOL stalled = self.fs && [self watchFSPlaybackAt:uptime time:time networkWaiting:waiting];
    if (self.collectBatteryDiagnostics)
        [self trackBuffering:(waiting || stalled) && !self.paused && !self.seekPending &&
            (self.fs || time <= self.savedTime) uptime:uptime];
    if (self.seekPending) {
        BOOL expiredSeek = uptime >= self.seekExpires;
        if (self.nativeMKV.primed && self.nativeSeekDispatched) [self completeSeek:YES time:time];
        else if (expiredSeek) [self completeSeek:NO time:0];
        return;
    }
    if (self.seekConfirmedAt > 0) {
        double sinceSeek = uptime - self.seekConfirmedAt;
        if (sinceSeek < 2 && (time < self.seekConfirmedTime - 0.2 || time > self.seekConfirmedTime + sinceSeek + 1)) return;
        self.seekConfirmedAt = 0;
    }
    if (!self.paused) {
        BOOL fineClock=[self.chrome needsFineClockAtTime:time duration:duration];
        [self scheduleTick:MSPlaybackTickInterval(self.localPlayback,self.ready,self.seekPending,
            waiting||self.bufferingSince>0,fineClock)];
    }
    if (stalled || (time == self.savedTime && duration == self.savedDuration)) return;
    double boundary = [self.chrome creditsBoundaryForDuration:duration];
    BOOL crossedCredits = boundary > 0 && self.savedTime < boundary && time >= boundary;
    self.savedTime = time;
    self.savedDuration = duration;
    [self.chrome updateTime:time duration:duration confirmed:NO];
    if (crossedCredits || uptime - self.lastBridgeUpdate >= (self.progressMessages ? (self.fs && self.fsDeadlineMode ? 15 : 8) : 5)) {
        self.lastBridgeUpdate = uptime;
        self.progressMessages++;
        self.report(@"progress", time, duration);
    }
}

static NSString *SLCodecLabel(uint32_t code, BOOL littleEndian) {
    char text[5] = {0};
    for (NSUInteger index = 0; index < 4; index++) {
        NSUInteger shift = (littleEndian ? index : 3 - index) * 8;
        unsigned char character = (code >> shift) & 0xff;
        if (character < 32 || character > 126) return nil;
        text[index] = character;
    }
    return [[NSString stringWithUTF8String:text] stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceCharacterSet];
}

- (NSDictionary *)batteryDiagnostics {
    if (self.finalDiagnostics) return self.finalDiagnostics;
    double pendingBuffer=self.bufferingSince>0?NSProcessInfo.processInfo.systemUptime-self.bufferingSince:0;
    double earlyBuffer=self.earlyBufferDuration+(self.earlyBuffer?pendingBuffer:0);
    NSMutableDictionary *d = [@{@"engine": self.fs ? @"FSPlayer" : (self.apple ? @"AVPlayer" : @"Unavailable"),
        @"hardware": self.fs ? ([self fsVideoToolboxOutput] ? @"VideoToolbox output observed" : @"VideoToolbox output unverified") : @"System managed; actual decoder unverified",
        @"format": self.format ?: @"Unknown", @"interface":@"UIKit", @"webKit":@"Browsing view hidden",
        @"progressMessages":@(self.progressMessages),
        @"path":self.fs ? @"Direct FSPlayer" : @"Direct AVPlayer",
        @"requestedEngine":self.requestedEngine ?: @"Automatic",
        @"saverAtStart":@(self.batterySaverAtStart), @"saverChanges":@(self.saverChanges),
        @"saverEligible":@(self.saverEligible), @"saverRejected":@(self.saverRejected),
        @"saverRelaxed":@(self.saverRelaxed),
        @"routeReason":self.routeReason ?: @"Unavailable",
        @"fallbackReason":self.fallbackReason ?: @"None",
        @"startupSeconds":@(self.startupSeconds), @"decoderStatus":@"Unavailable",
        @"bufferEvents":@(self.bufferingEvents),
        @"bufferSeconds":@(self.bufferingDuration+pendingBuffer),
        @"earlyBufferSeconds":@(earlyBuffer),
        @"ongoingBufferSeconds":@(MAX(0,self.bufferingDuration+pendingBuffer-earlyBuffer)),
        @"decoderEvidence":self.fs?(self.fs.monitor.vdecoder ?: @"No decoded frame observed"):@"AVPlayer active decoder not exposed"} mutableCopy];
    if (self.nativeMKV) {
        [d addEntriesFromDictionary:self.nativeMKV.metrics];
        if (self.nativeArtworkDismissedMs > 0) d[@"loadingArtworkDismissedMs"] = @(self.nativeArtworkDismissedMs);
        d[@"engine"] = @"Native compressed MKV (experimental)";
        d[@"path"] = @"Independent Matroska demux and Apple sample synchronizer";
        d[@"renderer"] = @"Apple compressed samples";
        d[@"hardware"] = @"System managed; selected decoder unavailable";
        d[@"decoderEvidence"] = @"Compressed H.264 submitted; hardware selection unverified";

        d[@"audioPath"] = @"FFmpeg AAC/AC3 to PCM; Apple audio renderer";
        d[@"profileEnabled"] = @(self.fsProfileEnabled);
        if (self.fsProfile) d[@"threadProfile"] = self.fsProfile;
    }
    if (self.fs) {
        d[@"configuration"] = self.fsDeadlineMode ? @"Deadline schedule / 15 s bridge" : @"Build 3 schedule / 8 s bridge";
        d[@"profileEnabled"] = @(self.fsProfileEnabled);
        d[@"profilingMode"] = self.fsProfileEnabled ? @"Detailed 30 s" : (self.fsProfileLight ? @"Lightweight 75 s" : @"Disabled");
        d[@"renderer"] = self.fsNativePresentation ? @"Apple decoded samples (serial enqueue)" : @"Metal Direct Binding";
        d[@"audioPath"] = @"FFmpeg decode and Core Audio output";
        d[@"networkPath"] = self.localPlayback ? @"Local file" : @"FFmpeg input";
        d[@"packetQueueConfiguration"] = self.fsBuild4Comparison ? @"Build 4 packet allocation" : @"Bounded descriptor reuse";
        if (self.fsResumeIssuedAt > 0) {
            d[@"resumeIssuedMs"] = @((self.fsResumeIssuedAt-self.startupStarted)*1000);
            if (self.fsResumeConfirmedAt > 0)
                d[@"resumeSeekMs"] = @((self.fsResumeConfirmedAt-self.fsResumeIssuedAt)*1000);
        }
        if (self.fsProfile) d[@"threadProfile"] = self.fsProfile;
        if (self.fsEngineBeginAt > 0) d[@"preEngineMs"] = @((self.fsEngineBeginAt - self.startupStarted)*1000);
        if (self.fsGPUReadyAt > 0) d[self.fsNativePresentation ? @"appNativeRendererReadyMs" : @"appFirstGPUMs"] = @((self.fsGPUReadyAt - self.startupStarted)*1000);
        if (self.readyAt > 0 && self.fsGPUReadyAt > 0)
            d[self.fsNativePresentation ? @"nativeReadyToOverlayDismissMs" : @"gpuToOverlayDismissMs"] = @((self.readyAt-self.fsGPUReadyAt)*1000);
        NSDictionary *metrics = FSLabPipelineCounters();
        [d addEntriesFromDictionary:metrics];
        d[@"hardwareSessionStatus"] = @"Session property unavailable through FSPlayer; FFmpeg requires hardware for H.264";
        d[@"engineBufferEvents"] = @(self.fsEngineBufferEvents);
        d[@"engineBufferSeconds"] = @(self.fsEngineBufferSeconds + (self.fsBufferStarted > 0 ?
            NSProcessInfo.processInfo.systemUptime - self.fsBufferStarted : 0));
        d[@"presentationStalls"] = @(self.fsStallCount);
        d[@"longestPresentationGap"] = @(self.fsLongestGap);
        d[@"recoveryAttempts"] = @(self.fsRecoveryAttempts);
        d[@"recoverySuccesses"] = @(self.fsRecoverySuccesses);
        d[@"recoveryUnconfirmed"] = @(self.fsRecoveryAttempts - self.fsRecoverySuccesses);
        d[@"recoveryReasons"] = self.fsRecoveryReasons ?: @[];
        d[@"manualRecovery"] = @(self.fsManualRecovery);
        if ([metrics[@"clockSamples"] doubleValue] > 0)
            d[@"meanAbsClockDriftMs"] = @([metrics[@"absoluteDriftTotalMs"] doubleValue] /
                                         [metrics[@"clockSamples"] doubleValue]);
        if (self.readyAt > 0) {
            double elapsed = NSProcessInfo.processInfo.systemUptime - self.readyAt;
            if (elapsed > 0) d[@"gpuSubmissionsPerSecond"] = @([metrics[@"gpuSubmissions"] doubleValue] / elapsed);
        }
        FSMonitor *monitor = self.fs.monitor;
        if (monitor.openInputLatency > 0) d[@"openInputMs"] = @(monitor.openInputLatency);
        if (monitor.findStreamInfoLatency > 0) d[@"streamDiscoveryMs"] = @(monitor.findStreamInfoLatency);
        if (monitor.prepareLatency > 0) d[@"prepareMs"] = @(monitor.prepareLatency);
        if (monitor.firstVideoFrameLatency > 0) d[@"decoderFirstOutputMs"] = @(monitor.firstVideoFrameLatency);
        d[@"renderingBackend"] = @"Metal direct binding";
        d[@"decoderStatus"] = [self fsVideoToolboxOutput] ? @"VideoToolbox frame output observed" : @"Unavailable";
        d[@"droppedFrames"] = @([self.fs dropFrameCount]);
        d[@"droppedBeforeReady"] = @(self.fsLostAtReady);
        if (monitor.width > 0 && monitor.height > 0) {
            d[@"resolution"] = [NSString stringWithFormat:@"%d × %d", monitor.width, monitor.height];
            d[@"pixelWidth"] = @(monitor.width);
            d[@"pixelHeight"] = @(monitor.height);
        }
        d[@"codec"] = monitor.videoMeta[FS_KEY_CODEC_NAME];
        d[@"selectedAudioCodec"] = monitor.audioMeta[FS_KEY_CODEC_NAME];
        if (monitor.bitrate > 0) d[@"indicatedBitrate"] = @(monitor.bitrate);
        if (monitor.fps > 0) d[@"nominalFPS"] = @(monitor.fps);
    } else if (self.apple) {
        AVPlayerItemAccessLogEvent *log = self.apple.currentItem.accessLog.events.lastObject;
        NSInteger dropped=[self appleDroppedFrames];
        if(dropped>=0)d[@"droppedFrames"]=@(dropped);
        if(self.appleDroppedAtReady>=0)d[@"droppedBeforeReady"]=@(self.appleDroppedAtReady);
        if (log.indicatedBitrate > 0) d[@"indicatedBitrate"]=@(log.indicatedBitrate);
        CGSize size = self.apple.currentItem.presentationSize;
        if (size.width > 0 && size.height > 0) {
            d[@"resolution"]=[NSString stringWithFormat:@"%.0f × %.0f",size.width,size.height];
            d[@"pixelWidth"]=@(size.width); d[@"pixelHeight"]=@(size.height);
        }
        if(self.observedAppleCodec)d[@"codec"]=self.observedAppleCodec;
        if(self.observedAppleFPS>0)d[@"nominalFPS"]=@(self.observedAppleFPS);
    }
    if (self.playbackFailure.length) d[@"playbackFailure"] = self.playbackFailure;
    d[@"offline"] = @(self.localPlayback);
    NSString *codec = [d[@"codec"] lowercaseString];
    if ([codec isEqual:@"h264"] || [codec isEqual:@"avc1"])
        d[@"hardwareCapability"] = VTIsHardwareDecodeSupported(kCMVideoCodecType_H264) ? @"H.264 hardware supported" : @"H.264 hardware support not reported";
    else if ([codec isEqual:@"hevc"] || [codec isEqual:@"hvc1"])
        d[@"hardwareCapability"] = VTIsHardwareDecodeSupported(kCMVideoCodecType_HEVC) ? @"HEVC hardware supported" : @"HEVC hardware support not reported";
    return d;
}

- (void)close {
    [self finish:@"closed"];
}

- (void)finish:(NSString *)event {
    if (self.closed) return;
    // Capture the final native position before tearing down either engine.
    if (self.ready && !self.seekPending && !self.seekConfirmedAt && [event isEqualToString:@"closed"]) {
        double t = self.nativeMKV ? self.nativeMKV.time : (self.fs ? self.fs.currentPlaybackTime : CMTimeGetSeconds(self.apple.currentTime));
        if (isfinite(t) && t >= 0) self.savedTime = t;
    }
    if ([event isEqual:@"failed"] && [self.format isEqual:@"mkv"])
        FSLabStartupStage(@"playback-failed", self.playbackFailure);
    if (self.collectBatteryDiagnostics && (self.ready || [event isEqual:@"failed"])) self.finalDiagnostics = [self batteryDiagnostics];
    self.closed = YES;
    [self.probe cancel];
    self.probe=nil;
    [self.timer invalidate];
    [self removeApple];
    [self.nativeMKV close];
    [self.nativeMKV.layer removeFromSuperlayer];
    self.nativeMKV = nil;
    if (self.fs) {
        if (self.fsPreparedObserver) [NSNotificationCenter.defaultCenter removeObserver:self.fsPreparedObserver];
        self.fsPreparedObserver = nil;
        if (self.fsBufferObserver) [NSNotificationCenter.defaultCenter removeObserver:self.fsBufferObserver];
        self.fsBufferObserver = nil;
        if (self.fsRendererFailure) [NSNotificationCenter.defaultCenter removeObserver:self.fsRendererFailure];
        if (self.fsFirstFrameObserver) [NSNotificationCenter.defaultCenter removeObserver:self.fsFirstFrameObserver];
        self.fsRendererFailure = nil;
        self.fsFirstFrameObserver = nil;
        if (self.fsFinished) [NSNotificationCenter.defaultCenter removeObserver:self.fsFinished];
        self.fsFinished = nil;
        if (self.fsSeekObserver) [NSNotificationCenter.defaultCenter removeObserver:self.fsSeekObserver];
        self.fsSeekObserver = nil;
        [self.fs.view removeFromSuperview];
        FSLabSetOperationProfiling(0);
        [self.fs shutdown];
        self.fs = nil;
    }
    if (self.startupStarted>0) [AVAudioSession.sharedInstance setActive:NO withOptions:AVAudioSessionSetActiveOptionNotifyOthersOnDeactivation error:NULL];
    [self.chrome setPlaying:NO];
    if ([event isEqual:@"failed"]) [self.chrome showPlaybackFailure:self.playbackFailure];
    else [self.chrome setLoading:NO];
    self.report(event, self.savedTime, self.savedDuration);
}

- (void)detach {
    [self.chrome invalidate];
    [self willMoveToParentViewController:nil];
    [self.view removeFromSuperview];
    [self removeFromParentViewController];
}
@end
