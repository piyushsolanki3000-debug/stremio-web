#import "SLPlayer.h"
#import "SLPlaybackChrome.h"
#import "SLAudioSampler.h"
#import "MSPlaybackPolicy.h"
#import "SLContainerProbe.h"
#import <AVKit/AVKit.h>
#import <VideoToolbox/VideoToolbox.h>
#import <MobileVLCKit/MobileVLCKit.h>
#import <math.h>

// StremIOS, Siddhant Rai. See StremIOS-LICENSE.txt.
#include "SLVLCRetirement.inc"
#include "SLRangeProbe.inc"

@interface SLPlayer ()
@property(nonatomic,strong) NSURL *url;
@property(nonatomic,strong) NSString *format;
@property double offset;
@property(copy) void (^report)(NSString *, double, double);
@property(nonatomic,strong) AVPlayer *apple;
@property(nonatomic,strong) AVPlayerLayer *appleLayer;
@property(nonatomic,strong) VLCMediaPlayer *vlc;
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
@property double vlcIssuedTarget;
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
@property NSInteger vlcLostAtReady;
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
    if ([payload[@"captions"] isKindOfClass:NSDictionary.class]) [self.chrome setCaptionModel:payload[@"captions"]];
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
    if ([self.format isEqualToString:@"mkv"]) [self startVLC];
    else [self startApple];
    [self scheduleTick:0.4];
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

- (void)startVLC {
    [self removeApple];
    self.started = [NSDate date];
    UIView *video = [[UIView alloc] initWithFrame:self.surface.bounds];
    video.autoresizingMask = UIViewAutoresizingFlexibleWidth | UIViewAutoresizingFlexibleHeight;
    [self.surface addSubview:video];
    self.vlc = [[VLCMediaPlayer alloc] initWithOptions:@[@"--quiet", @"--no-video-title-show", @"--no-osd", @"--avcodec-hw=any"]];
    self.vlc.libraryInstance.loggers = nil;
    self.vlc.drawable = video;
    self.vlc.media = [VLCMedia mediaWithURL:self.url];
    if (!self.url.isFileURL) [self.vlc.media addOption:@":network-caching=2000"];
    self.vlc.audio.muted = self.offset > 0;
    [self.vlc play];

}

- (void)setPlaybackPaused:(BOOL)paused {
    self.paused = paused;
    [self.chrome setPlaying:!paused];
    if (self.ready && paused && !self.seekPending) [self.timer invalidate];
    else [self scheduleTick:0.4];
    if (paused) {
        [self.vlc pause];
        [self.apple pause];
    } else {
        [self.vlc play];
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
    BOOL pending = self.seekPending;
    self.seekSequence = sequence;
    self.seekPending = YES;
    if (self.savedDuration <= 0 || (!self.apple && !self.vlc.isSeekable)) {
        [self completeSeek:NO time:0];
        return;
    }
    self.seekTarget = fmin(self.savedDuration, fmax(0, time));
    [self scheduleTick:0.4];
    if (self.vlc) {
        if (!pending) [self issueVLCSeek];
        return;
    }
    self.seekExpires = NSProcessInfo.processInfo.systemUptime + 10;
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

- (void)issueVLCSeek {
    self.vlcIssuedTarget = self.seekTarget;
    self.seekExpires = NSProcessInfo.processInfo.systemUptime + 10;
    self.vlc.time = [VLCTime timeWithNumber:@(self.vlcIssuedTarget * 1000)];
}

- (NSArray<NSDictionary *> *)embeddedSubtitleTracks {
    if (!self.ready || !self.vlc) return @[];
    NSArray *indexes = self.vlc.videoSubTitlesIndexes;
    NSArray *names = self.vlc.videoSubTitlesNames;
    NSMutableArray<NSDictionary *> *tracks = [NSMutableArray array];
    for (NSUInteger i = 0; i < MIN(indexes.count, (NSUInteger)200); i++) {
        NSNumber *identifier = [indexes[i] isKindOfClass:NSNumber.class] ? indexes[i] : nil;
        if (!identifier || identifier.integerValue < 0) continue;
        NSString *name = i < names.count && [names[i] isKindOfClass:NSString.class] ? names[i] : @"";
        [tracks addObject:@{@"id":identifier, @"name":name.length ? name : @"Subtitle track"}];
    }
    return tracks;
}

- (void)selectEmbeddedSubtitle:(NSInteger)identifier {
    if (!self.ready || !self.vlc) return;
    if (identifier == -1) {
        self.vlc.currentVideoSubTitleIndex = -1;
        return;
    }
    for (NSDictionary *track in [self embeddedSubtitleTracks]) {
        if ([track[@"id"] integerValue] == identifier) {
            self.vlc.currentVideoSubTitleIndex = (int)identifier;
            return;
        }
    }
}

- (NSArray<NSDictionary *> *)vlcAudioTracks {
    NSArray *indexes = self.vlc.audioTrackIndexes;
    NSArray *names = self.vlc.audioTrackNames;
    int current = self.vlc.currentAudioTrackIndex;
    NSMutableArray<NSDictionary *> *tracks = [NSMutableArray array];
    for (NSUInteger i = 0; i < MIN(indexes.count, (NSUInteger)200); i++) {
        NSNumber *identifier = [indexes[i] isKindOfClass:NSNumber.class] ? indexes[i] : nil;
        if (!identifier || identifier.integerValue < 0) continue;
        NSString *name = i < names.count && [names[i] isKindOfClass:NSString.class] ? names[i] : @"";
        [tracks addObject:@{@"id":identifier,
                            @"name":name.length ? name : [NSString stringWithFormat:@"Track %lu", (unsigned long)tracks.count + 1],
                            @"selected":@(identifier.intValue == current)}];
    }
    return tracks;
}

- (void)loadAudioTracks:(void (^)(NSArray<NSDictionary *> *))completion {
    if (!self.ready || self.closed) { completion(@[]); return; }
    if (self.vlc) { completion([self vlcAudioTracks]); return; }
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
    if (self.vlc) {
        for (NSDictionary *track in [self vlcAudioTracks]) {
            if ([track[@"id"] integerValue] == identifier) {
                self.vlc.currentAudioTrackIndex = (int)identifier;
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
    if (!self.ready || !self.apple.currentItem || self.paused) {
        result(0,@[]);
        return;
    }
    if (!self.audioSampler) self.audioSampler = [SLAudioSampler new];
    [self.audioSampler startWithItem:self.apple.currentItem result:result];
}

- (void)cancelAudioSample {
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

- (void)tick {
    double time = self.vlc ? self.vlc.time.value.doubleValue / 1000 : CMTimeGetSeconds(self.apple.currentTime);
    double duration = self.vlc ?
        (self.ready && [self.format isEqual:@"mkv"] && self.savedDuration>0 ? self.savedDuration : self.vlc.media.length.value.doubleValue / 1000) : CMTimeGetSeconds(self.apple.currentItem.duration);
    BOOL expired = !self.ready && -self.started.timeIntervalSinceNow > 18;
    VLCMediaPlayerState vlcState = self.vlc.state;
    BOOL failed = self.vlc ? vlcState == VLCMediaPlayerStateError :
        self.apple.currentItem.status == AVPlayerItemStatusFailed;
    if (failed || (!self.ready && expired)) {
        if (!self.vlc && !self.ready && (self.batterySaverAtStart||self.saverEnabledNow)) {
            self.saverRejected=YES;
            self.fallbackReason=@"Battery Saver blocked VLC fallback after AVPlayer failed to start";
            [self finish:@"failed"];
            return;
        }
        if (!self.vlc && !self.ready && ![self.format isEqualToString:@"hls"]) {
            self.seeking = NO;
            self.fallbackReason=failed ? @"AVPlayer reported an item error" : @"AVPlayer startup timed out";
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
            self.apple.currentItem.status == AVPlayerItemStatusReadyToPlay;
        if (!output || self.seeking) return;
        // Wait for seekability and duration before restoring a saved position.
        if (self.offset >= 5 && (!duration || (self.vlc && !self.vlc.isSeekable))) return;
        double target = MSResumePosition(self.offset, duration);
        if (target > 0) {
            if (self.vlc) {
                if (fabs(time - target) > 2) {
                    if (!self.seeking && !self.resumeRequested) {
                        self.resumeRequested = YES;
                        self.vlc.time = [VLCTime timeWithNumber:@(target * 1000)];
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
        self.vlc.audio.muted = NO;
        if (self.apple && !self.applePositioned) {
            self.applePositioned = YES;
            [self.apple play];
        }
        if (self.apple && time <= 0) return;
        self.ready = YES;
        self.readyAt=NSProcessInfo.processInfo.systemUptime;
        self.startupSeconds=self.readyAt-self.startupStarted;
        if (self.collectBatteryDiagnostics) {
            if (self.vlc) self.vlcLostAtReady=self.vlc.media.statistics.lostPictures;
            else {
                self.appleDroppedAtReady=[self appleDroppedFrames];
                [self readAppleCodec];
            }
        }
        self.lastBridgeUpdate = NSProcessInfo.processInfo.systemUptime;
        NSLog(@"Lite playback engine: %@; hardware decoding requested for VLC, actual decoder not verified", self.vlc ? @"VLC" : @"AVPlayer");
        [self selectEmbeddedSubtitle:-1];
        if (self.paused) [self setPlaybackPaused:YES];
        self.savedTime = time;
        self.savedDuration = duration;
        NSString *format=[self.format uppercaseString];
        NSString *active=self.vlc ?
            ([self.format isEqual:@"mkv"]?@"VLC · Direct MKV":[@"VLC · " stringByAppendingString:format.length?format:@"Direct playback"]) :
            ([self.format isEqual:@"mp4"]?@"AVPlayer · Direct MP4":[@"AVPlayer · " stringByAppendingString:format.length?format:@"Direct playback"]);
        [self.chrome setEngineIndicator:active];
        [self.chrome setLoading:NO];
        [self.chrome setPlaying:!self.paused];
        [self.chrome updateTime:time duration:duration confirmed:YES];
        self.report(@"ready", time, duration);
    }
    double uptime = NSProcessInfo.processInfo.systemUptime;
    BOOL waiting=self.vlc ? vlcState==VLCMediaPlayerStateBuffering :
        self.apple.timeControlStatus==AVPlayerTimeControlStatusWaitingToPlayAtSpecifiedRate;
    if (self.collectBatteryDiagnostics)
        [self trackBuffering:waiting && !self.paused && !self.seekPending && time<=self.savedTime uptime:uptime];
    if (self.seekPending) {
        BOOL reached = self.vlc && fabs(time - self.vlcIssuedTarget) <= 1.0;
        BOOL expiredSeek = uptime >= self.seekExpires;
        if (self.vlc && (reached || expiredSeek) && self.vlcIssuedTarget != self.seekTarget) [self issueVLCSeek];
        else if (reached) [self completeSeek:YES time:time];
        else if (expiredSeek) [self completeSeek:NO time:0];
        return;
    }
    if (self.seekConfirmedAt > 0) {
        double sinceSeek = uptime - self.seekConfirmedAt;
        if (sinceSeek < 2 && (time < self.seekConfirmedTime - 0.2 || time > self.seekConfirmedTime + sinceSeek + 1)) return;
        self.seekConfirmedAt = 0;
    }
    if (self.vlc && vlcState == VLCMediaPlayerStateEnded) {
        [self finish:@"ended"];
        return;
    }
    if (!self.paused) {
        BOOL fineClock=[self.chrome needsFineClockAtTime:time duration:duration];
        [self scheduleTick:MSPlaybackTickInterval(self.localPlayback,self.ready,self.seekPending,
            waiting||self.bufferingSince>0,fineClock)];
    }
    if (time == self.savedTime && duration == self.savedDuration) return;
    double boundary = [self.chrome creditsBoundaryForDuration:duration];
    BOOL crossedCredits = boundary > 0 && self.savedTime < boundary && time >= boundary;
    self.savedTime = time;
    self.savedDuration = duration;
    [self.chrome updateTime:time duration:duration confirmed:NO];
    if (crossedCredits || uptime - self.lastBridgeUpdate >= (self.progressMessages ? 8 : 5)) {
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
    NSMutableDictionary *d = [@{@"engine": self.vlc ? @"VLC" : (self.apple ? @"AVPlayer" : @"Unavailable"),
        @"hardware": self.vlc ? @"Requested; actual decoder unverified" : @"System managed; actual decoder unverified",
        @"format": self.format ?: @"Unknown", @"interface":@"UIKit", @"webKit":@"Browsing view hidden",
        @"progressMessages":@(self.progressMessages),
        @"path":self.vlc ? @"Direct VLC" : @"Direct AVPlayer",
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
        @"decoderEvidence":self.vlc?@"libVLC hardware request; active decoder not exposed":@"AVPlayer active decoder not exposed"} mutableCopy];
    if (self.vlc) {
        VLCMediaStats stats = self.vlc.media.statistics;
        d[@"displayedPictures"] = @(stats.displayedPictures);
        d[@"droppedFrames"] = @(stats.lostPictures);
        d[@"droppedBeforeReady"] = @(MIN(MAX(0,self.vlcLostAtReady),stats.lostPictures));
        if (stats.displayedPictures > 0 && stats.lostPictures >= 0)
            d[@"droppedPercent"] = @(100.0*stats.lostPictures/((double)stats.displayedPictures+stats.lostPictures));
        CGSize size = self.vlc.videoSize;
        if (size.width > 0 && size.height > 0) {
            d[@"resolution"]=[NSString stringWithFormat:@"%.0f × %.0f",size.width,size.height];
            d[@"pixelWidth"]=@(size.width); d[@"pixelHeight"]=@(size.height);
        }
        for (NSDictionary *track in self.vlc.media.tracksInformation) {
            NSNumber *codec=track[VLCMediaTracksInformationCodec];
            if (![codec isKindOfClass:NSNumber.class]) continue;
            if (!d[@"codec"] && [track[VLCMediaTracksInformationType] isEqual:VLCMediaTracksInformationTypeVideo])
                d[@"codec"]=SLCodecLabel(codec.unsignedIntValue,YES);
            if ([track[VLCMediaTracksInformationType] isEqual:VLCMediaTracksInformationTypeAudio] &&
                [track[VLCMediaTracksInformationId] intValue]==self.vlc.currentAudioTrackIndex)
                d[@"selectedAudioCodec"]=SLCodecLabel(codec.unsignedIntValue,YES);
        }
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
        double t = self.vlc ? self.vlc.time.value.doubleValue / 1000 : CMTimeGetSeconds(self.apple.currentTime);
        if (isfinite(t) && t >= 0) self.savedTime = t;
    }
    if (self.collectBatteryDiagnostics && self.ready) self.finalDiagnostics = [self batteryDiagnostics];
    self.closed = YES;
    [self.probe cancel];
    self.probe=nil;
    [self.timer invalidate];
    [self removeApple];
    if (self.vlc) {
        [MSVLCRetirement retire:self.vlc completion:nil];
        self.vlc = nil;
    }
    if (self.startupStarted>0) [AVAudioSession.sharedInstance setActive:NO withOptions:AVAudioSessionSetActiveOptionNotifyOthersOnDeactivation error:NULL];
    [self.chrome setPlaying:NO];
    if ([event isEqual:@"failed"]) [self.chrome showPlaybackFailure];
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
