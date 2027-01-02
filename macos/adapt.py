#!/usr/bin/env python3
"""Generate the desktop build from the verified iPad source."""
from pathlib import Path
import sys

out = Path(sys.argv[1])
out.mkdir(parents=True, exist_ok=True)
for name in ('SLPlayer.h', 'SLPlayer.m', 'main.m'):
    source = Path('native', name).read_text()
    def change(old, new):
        global source
        if old not in source:
            raise ValueError(f'{name}: iPad source changed: {old[:70]}')
        source = source.replace(old, new)
    if name != 'SLPlayer.m': change('#import <UIKit/UIKit.h>', '#import "SLMacPlatform.h"')
    for old, new in [('UIViewController','NSViewController'),('UIView','NSView'),
                     ('UIViewAutoresizingFlexibleWidth','NSViewWidthSizable'),
                     ('UIViewAutoresizingFlexibleHeight','NSViewHeightSizable')]:
        if old in source:
            change(old,new)
    source = source.replace('NSViewAutoresizingFlexibleWidth','NSViewWidthSizable').replace('NSViewAutoresizingFlexibleHeight','NSViewHeightSizable')
    if name == 'SLPlayer.m':
        change('    self.apple = [AVPlayer playerWithURL:self.url];',
               '    self.apple = [AVPlayer playerWithURL:self.url];\n'
               '    self.apple.allowsExternalPlayback = YES;\n'
               '    [self.chrome setAirPlayPlayer:self.apple];')
        change('- (void)removeApple {', '- (void)removeApple {\n    [self.chrome setAirPlayPlayer:nil];')
        change('#import <MobileVLCKit/MobileVLCKit.h>', '#import <VLCKit/VLCKit.h>\n#import "SLMacVLCVideo.h"')
        change('#import "SLMacVLCVideo.h"', '#import "SLMacVLCVideo.h"\n#import <CoreAudio/CoreAudio.h>')
        change('@implementation SLPlayer', """static NSString *SLDefaultAudioOutputUID(AudioDeviceID *output) {
    AudioObjectPropertyAddress address = {kAudioHardwarePropertyDefaultOutputDevice,
        kAudioObjectPropertyScopeGlobal, kAudioObjectPropertyElementMain};
    AudioDeviceID device = kAudioObjectUnknown;
    UInt32 size = sizeof(device);
    if (AudioObjectGetPropertyData(kAudioObjectSystemObject,&address,0,NULL,&size,&device) != noErr ||
        device == kAudioObjectUnknown) return nil;
    *output = device;
    address.mSelector = kAudioDevicePropertyDeviceUID;
    CFStringRef uid = NULL;
    size = sizeof(uid);
    if (AudioObjectGetPropertyData(device,&address,0,NULL,&size,&uid) != noErr) return nil;
    return CFBridgingRelease(uid);
}

static NSInteger SLAirPlayCompensation(AudioDeviceID device) {
    if (device == kAudioObjectUnknown) return 0;
    AudioObjectPropertyAddress address = {kAudioDevicePropertyTransportType,
        kAudioObjectPropertyScopeGlobal, kAudioObjectPropertyElementMain};
    UInt32 transport = 0, size = sizeof(transport);
    if (AudioObjectGetPropertyData(device,&address,0,NULL,&size,&transport) != noErr ||
        transport != kAudioDeviceTransportTypeAirPlay) return 0;
    address.mSelector = kAudioDevicePropertyNominalSampleRate;
    Float64 rate = 0;
    size = sizeof(rate);
    if (AudioObjectGetPropertyData(device,&address,0,NULL,&size,&rate) != noErr ||
        !isfinite(rate) || rate <= 0) return 0;
    address.mSelector = kAudioDevicePropertyLatency;
    address.mScope = kAudioDevicePropertyScopeOutput;
    UInt32 frames = 0;
    size = sizeof(frames);
    if (AudioObjectGetPropertyData(device,&address,0,NULL,&size,&frames) != noErr) return 0;
    return -(NSInteger)lround(fmin(5000,frames*1000.0/rate));
}

static NSString * const SLVLCAudioSyncDefaults = @"macVLCAudioSyncByOutput";
@implementation SLPlayer {
    NSString *_audioSyncOutput;
    NSNumber *_audioSyncSessionOverride;
    NSInteger _audioSyncOffset;
    NSTimeInterval _audioSyncLastCheck;
}

- (void)updateVLCAudioSync:(id)requested {
    if (!self.vlc || !self.ready || self.closed) return;
    NSTimeInterval now = NSProcessInfo.processInfo.systemUptime;
    if (!requested && now - _audioSyncLastCheck < 1) return;
    _audioSyncLastCheck = now;
    AudioDeviceID device = kAudioObjectUnknown;
    NSString *output = SLDefaultAudioOutputUID(&device);
    NSUserDefaults *defaults = NSUserDefaults.standardUserDefaults;
    NSDictionary *offsets = [defaults dictionaryForKey:SLVLCAudioSyncDefaults] ?: @{};
    NSNumber *saved = output ? offsets[output] : nil;
    if (requested == NSNull.null) saved = nil;
    else if ([requested isKindOfClass:NSNumber.class])
        saved = @(MAX(-5000,MIN(5000,[requested integerValue])));
    if (requested && output) {
        NSMutableDictionary *updated = [offsets mutableCopy];
        if (saved) updated[output] = saved;
        else [updated removeObjectForKey:output];
        [defaults setObject:updated forKey:SLVLCAudioSyncDefaults];
    }
    if (output != _audioSyncOutput && ![output isEqualToString:_audioSyncOutput]) {
        _audioSyncOutput = [output copy];
        _audioSyncSessionOverride = nil;
    }
    if (!output && requested) _audioSyncSessionOverride = saved;
    NSNumber *override = saved ?: _audioSyncSessionOverride;
    _audioSyncOffset = override ? MAX(-5000,MIN(5000,override.integerValue)) : SLAirPlayCompensation(device);
    NSInteger delay = _audioSyncOffset * 1000;
    if (self.vlc.currentAudioPlaybackDelay != delay) self.vlc.currentAudioPlaybackDelay = delay;
    [self.chrome setVLCAudioSyncAvailable:YES offset:_audioSyncOffset];
}""")
        change('- (void)tick {', '- (void)tick {\n    [self updateVLCAudioSync:nil];')
        change('    [self.chrome setPlaying:NO];\n    if ([event isEqual:', '    [self.chrome setVLCAudioSyncAvailable:NO offset:0];\n    [self.chrome setPlaying:NO];\n    if ([event isEqual:')
        change('@property(nonatomic,strong) VLCMediaPlayer *vlc;', '@property(nonatomic,strong) VLCMediaPlayer *vlc;\n@property(nonatomic,strong) NSView *vlcView;\n@property(nonatomic,strong) SLMacVLCVideo *fallbackView;\n@property BOOL useFallbackOutput;\n@property(nonatomic,strong) id vlcStateObserver;')

        change('        self.modalPresentationStyle = UIModalPresentationFullScreen;','')
        change('- (void)viewDidLoad {','- (void)loadView { self.view = [[NSView alloc] initWithFrame:NSMakeRect(0,0,1100,700)]; }\n\n- (void)viewDidLoad {')
        change('    self.view.backgroundColor = UIColor.blackColor;', '    self.view.wantsLayer = YES;\n    self.view.layer.backgroundColor = NSColor.blackColor.CGColor;')
        change('    self.surface.userInteractionEnabled = NO;', '    self.surface.wantsLayer = YES;')
        change('    self.vlc.audio.muted = self.offset > 0;', '    self.vlc.audio.muted = self.offset > 0;')
        change('    [self.chrome updateTime:time duration:duration confirmed:NO];', '''    if (self.apple) {
        double buffered = 0;
        for (NSValue *value in self.apple.currentItem.loadedTimeRanges) {
            CMTimeRange range = value.CMTimeRangeValue;
            double from = CMTimeGetSeconds(range.start), to = CMTimeGetSeconds(CMTimeRangeGetEnd(range));
            if (isfinite(from) && isfinite(to) && from <= time && time <= to) buffered = MAX(buffered,to);
        }
        [self.chrome setBufferedTime:buffered];
    }
    [self.chrome updateTime:time duration:duration confirmed:NO];''')
        change('self.offset >= 5 && (!duration || (self.vlc && !self.vlc.isSeekable))',
               'self.offset >= 1 && (!duration || (self.vlc && !self.vlc.isSeekable))')
        change('double target = MSResumePosition(self.offset, duration);',
               'double target = self.offset > 0 && duration > self.offset ? self.offset : 0;')
        change('if (fabs(time - target) > 2) {','if (!self.resumeRequested || fabs(time - target) > 1.25) {')
        change('                            player.offset = 0;\n                            [player.apple play];',
               '                            player.offset = 0;\n                            [player.apple play];\n                        } else {\n                            [player finish:@"failed"];'.replace('} else {','} else {'))

        change('- (void)viewDidLayoutSubviews', '- (void)viewDidLayout')
        change('[super viewDidLayoutSubviews]', '[super viewDidLayout]')
        start = source.index('    CGSize size = self.view.bounds.size;')
        end = source.index('    [CATransaction begin];',start)
        source = source[:start]+'    self.surface.frame = self.view.bounds;\n'+source[end:]
        change('    self.vlc.libraryInstance.loggers = nil;', '''    if ([NSProcessInfo.processInfo.arguments containsObject:@"--playback-smoke"]) {
        VLCConsoleLogger *logger = [VLCConsoleLogger new];
        logger.level = kVLCLogLevelDebug;
        self.vlc.libraryInstance.loggers = @[logger];
    }''')
        change('    NSView *video = [[NSView alloc] initWithFrame:self.surface.bounds];', '''    [self.vlcView removeFromSuperview];
    self.fallbackView = nil;
    NSView *video;
    if (self.useFallbackOutput || [NSProcessInfo.processInfo.arguments containsObject:@"--playback-smoke"]) {
        self.fallbackView = [[SLMacVLCVideo alloc] initWithFrame:self.surface.bounds];
        video = self.fallbackView;
    } else video = [[VLCVideoView alloc] initWithFrame:self.surface.bounds];
    self.vlcView = video;''')
        change('    self.vlc.drawable = video;', '    if (!self.fallbackView) [self.vlc setVideoView:(VLCVideoView *)video];')
        change('    self.vlc.media = [VLCMedia mediaWithURL:self.url];', '''    self.vlc.media = [VLCMedia mediaWithURL:self.url];
    if (self.fallbackView) [self.vlc.media addOption:@":avcodec-hw=none"];''')

        change('    self.vlc = [[VLCMediaPlayer alloc] initWithOptions:@[@"--quiet", @"--no-video-title-show", @"--no-osd", @"--avcodec-hw=any"]];', '''    NSMutableArray *options = [@[@"--quiet", @"--no-video-title-show", @"--no-osd", @"--avcodec-hw=any", @"--stats", @"--freetype-background-opacity=0", @"--no-play-and-pause"] mutableCopy];
    if ([NSProcessInfo.processInfo.arguments containsObject:@"--playback-smoke"])
        [options addObjectsFromArray:@[@"--aout=dummy", @"--avcodec-hw=none"]];
    if (self.fallbackView) [options addObject:@"--avcodec-hw=none"];
    self.vlc = self.fallbackView ? [self.fallbackView playerWithOptions:options] :
        [[VLCMediaPlayer alloc] initWithOptions:options];
    if (!self.vlc) { [self finish:@"failed"]; return; }''')
        change('    [self.vlc play];\n\n}', '''    if (self.vlcStateObserver) [NSNotificationCenter.defaultCenter removeObserver:self.vlcStateObserver];
    __weak SLPlayer *weakPlayer = self;
    self.vlcStateObserver = [NSNotificationCenter.defaultCenter addObserverForName:VLCMediaPlayerStateChanged
        object:self.vlc queue:NSOperationQueue.mainQueue usingBlock:^(NSNotification *event) {
        SLPlayer *player = weakPlayer;
        if (player.vlc == event.object && player.vlc.state == VLCMediaPlayerStateEnded) [player finishAtMediaEnd];
    }];
    [self.vlc play];

}''')
        change('    self.closed = YES;\n    [self.probe cancel];', '''    self.closed = YES;
    if (self.vlcStateObserver) [NSNotificationCenter.defaultCenter removeObserver:self.vlcStateObserver];
    self.vlcStateObserver = nil;
    [self.probe cancel];''')
        change('            [player tick];\n            [player finish:@"ended"];',
               '            if (!player || note.object != player.apple.currentItem) return;\n            [player finishAtMediaEnd];')
        change('    if (self.vlc && vlcState == VLCMediaPlayerStateEnded) {\n        [self finish:@"ended"];\n        return;\n    }','')
        change('    if (failed || (!self.ready && expired)) {', '''    if (!failed && self.ready && self.vlc && vlcState == VLCMediaPlayerStateEnded) {
        [self finishAtMediaEnd];
        return;
    }
    if (failed || (!self.ready && expired)) {''')
        change('- (void)finish:(NSString *)event {', '''- (void)finishAtMediaEnd {
    if (!self.ready || self.closed) return;
    double duration = self.vlc ? self.savedDuration : CMTimeGetSeconds(self.apple.currentItem.duration);
    if (isfinite(duration) && duration > 0) {
        self.savedTime = duration;
        self.savedDuration = duration;
    }
    [self finish:@"ended"];
}

- (void)finish:(NSString *)event {''')
        change('    BOOL expired = !self.ready && -self.started.timeIntervalSinceNow > 18;', '''
    if (self.vlc && !self.ready && !self.fallbackView && !self.useFallbackOutput &&
        !self.vlc.hasVideoOut && time > 1.5 && -self.started.timeIntervalSinceNow > 2) {
        [MSVLCRetirement retire:self.vlc completion:nil];
        self.vlc = nil;
        self.useFallbackOutput = YES;
        self.resumeRequested = NO;
        [self startVLC];
        return;
    }
    BOOL expired = !self.ready && -self.started.timeIntervalSinceNow > 18;''')
        change('self.vlc.hasVideoOut && time > 0 &&\n            self.vlc.media.statistics.displayedPictures > 0 :',
               'time > 0 && (self.fallbackView ? self.fallbackView.receivedFrame :\n            self.vlc.hasVideoOut && (self.vlc.media.statistics.displayedPictures > 0 || self.vlc.videoSize.width > 0)) :')
        change('    if (failed || (!self.ready && expired)) {', '''    if (failed || (!self.ready && expired)) {
        if (self.vlc) NSLog(@"Desktop VLC readiness failed (state=%ld, vout=%d, time=%.2f, dimensions=%.0fx%.0f, pictures=%ld)",
            (long)vlcState, self.vlc.hasVideoOut, time, self.vlc.videoSize.width, self.vlc.videoSize.height,
            (long)self.vlc.media.statistics.displayedPictures);
''')

        change('        if ([name isEqual:@"seek"] && !player.closed) {', '''        if ([name isEqual:@"audioSyncOffset"]) {
            [player updateVLCAudioSync:value];
            return;
        }
        if ([name isEqual:@"volume"]) {
            float volume = [value floatValue];
            player.apple.volume = volume;
            player.vlc.audio.volume = (int)roundf(volume * 100);
            return;
        }
        if ([name isEqual:@"seek"] && !player.closed) {''')


        start = source.index('    AVAudioSession *audio')
        end = source.index('    self.startupStarted',start)
        source = source[:start]+source[end:]
        change('UIApplication.sharedApplication.applicationState == UIApplicationStateBackground','NSApplication.sharedApplication.isHidden')
        change('@"interface":@"UIKit"','@"interface":@"AppKit"')
        change('    if (self.startupStarted>0) [AVAudioSession.sharedInstance setActive:NO withOptions:AVAudioSessionSetActiveOptionNotifyOthersOnDeactivation error:NULL];','')
        change('    [self willMoveToParentViewController:nil];','')
    if name == 'main.m':
        change('App : UIResponder <UIApplicationDelegate','App : NSObject <NSApplicationDelegate')
        change('UIWindow','NSWindow')
        change('UINavigationController *traktNavigation','NSWindow *traktNavigation')
        start=source.index('- (NSViewController *)childViewControllerForStatusBarHidden')
        end=source.index('@end',start)
        source=source[:start]+'- (void)loadView { self.view = [[NSView alloc] initWithFrame:NSMakeRect(0,0,1100,700)]; }\n'+source[end:]
        change('self.window.rootViewController','self.window.contentViewController')
        for line in ['    [root setNeedsStatusBarAppearanceUpdate];','    [NSViewController attemptRotationToDeviceOrientation];',
                     '    [player didMoveToParentViewController:root];']:
            change(line,'')
        change('UINavigationController *navigation','NSWindow *navigation')
        change('[navigation dismissViewControllerAnimated:YES completion:nil]','[navigation orderOut:nil]')
        start=source.index('    NSViewController *controller = [NSViewController new];',source.index('- (void)connectTrakt:'))
        end=source.index('    [self.traktWeb loadRequest:',start)
        source=source[:start]+'''    NSViewController *controller = [NSViewController new];
    controller.view = self.traktWeb;
    self.traktNavigation = [NSWindow windowWithContentViewController:controller];
    self.traktNavigation.title = @"Connect Trakt";
    [self.traktNavigation setContentSize:NSMakeSize(740, 580)];
    [self.traktNavigation makeKeyAndOrderFront:nil];
'''+source[end:]
        change(' || self.window.contentViewController.presentedViewController','')
        change('UIApplication.sharedApplication.applicationState == UIApplicationStateBackground','NSApplication.sharedApplication.isHidden')
        change('UIPasteboard.generalPasteboard.string = report','SLMacCopy(report)')
        change('[UIApplication.sharedApplication openURL:url options:@{} completionHandler:nil]','[NSWorkspace.sharedWorkspace openURL:url]')
        change('- (BOOL)application:(UIApplication *)application didFinishLaunchingWithOptions:(NSDictionary *)options {','- (void)applicationDidFinishLaunching:(NSNotification *)notification {')
        change('    self.window = [[NSWindow alloc] initWithFrame:UIScreen.mainScreen.bounds];','''    self.window = [[NSWindow alloc] initWithContentRect:NSMakeRect(0,0,1100,700)
        styleMask:NSWindowStyleMaskTitled|NSWindowStyleMaskClosable|NSWindowStyleMaskMiniaturizable|NSWindowStyleMaskResizable
        backing:NSBackingStoreBuffered defer:NO];
    self.window.title = @"Stremio Lite";
    self.window.minSize = NSMakeSize(560, 380);
    self.window.collectionBehavior = NSWindowCollectionBehaviorFullScreenPrimary;
    [self.window center];
    SLMacInstallMenu();
''')
        change('    root.view.backgroundColor = UIColor.blackColor;', '    root.view.wantsLayer = YES;\n    root.view.layer.backgroundColor = NSColor.blackColor.CGColor;')
        change('    config.allowsInlineMediaPlayback = YES;','')
        change('#import "SLMacPlatform.h"', '#import "SLMacPlatform.h"\n#import "SLMacTrailer.h"\n#import "SLPlaybackChrome.h"\n#import <AVFoundation/AVFoundation.h>')
        change('@property(nonatomic,strong) NSWindow *window;', '@property(nonatomic,strong) NSWindow *window;\n@property(nonatomic,strong) SLMacTrailer *trailer;')
        change('    NSString *action = String(body[@"action"]);', '''    NSString *action = String(body[@"action"]);
    if ([action isEqual:@"macTrailer"]) {
        if (message.webView != self.web || !message.frameInfo.isMainFrame) return;
        if (!self.trailer) self.trailer = [SLMacTrailer new];
        [self.trailer showVideo:String(body[@"video"]) title:String(body[@"title"]) inWindow:self.window];
        return;
    }
    if ([action isEqual:@"macCredential"]) {
        SLMacStoreCredential(String(body[@"key"]),body[@"value"]);
        return;
    }''')
        change('    NSURL *bridge = [bundle URLForResource:@"account-bridge" withExtension:@"js"];', '''    [config.userContentController addUserScript:[[WKUserScript alloc] initWithSource:SLMacCredentialScript()
        injectionTime:WKUserScriptInjectionTimeAtDocumentStart forMainFrameOnly:YES]];
    NSURL *bridge = [bundle URLForResource:@"account-bridge" withExtension:@"js"];''')

        for line in ['    self.web.backgroundColor = UIColor.clearColor;', '    self.web.scrollView.backgroundColor = UIColor.clearColor;', '    self.web.opaque = NO;']:
            change(line,'')
        change('    UILayoutGuide *safe = root.view.safeAreaLayoutGuide;', '    NSView *safe = root.view;')
        change('    [self.window makeKeyAndVisible];','    [self.window makeKeyAndOrderFront:nil];')
        change('    [self.web loadFileURL:self.shellURL allowingReadAccessToURL:[self.shellURL URLByDeletingLastPathComponent]];', '''
    [self.web loadFileURL:self.shellURL allowingReadAccessToURL:[self.shellURL URLByDeletingLastPathComponent]];
    NSArray<NSString *> *arguments = NSProcessInfo.processInfo.arguments;
    if (arguments.count == 4 && [arguments[1] isEqual:@"--playback-smoke"])
        [self runPlaybackSmoke:arguments[2] format:arguments[3]];
''')
        start=source.index('    return YES;',source.index('- (void)applicationDidFinishLaunching:'))
        source=source[:start]+'''    [NSApplication.sharedApplication activateIgnoringOtherApps:YES];
    if ([arguments containsObject:@"--chrome-smoke"]) [self runChromeSmoke];
    if (arguments.count == 3 && [arguments[1] isEqual:@"--trailer-smoke"]) {
        self.trailer = [SLMacTrailer new];
        [self.trailer showVideo:arguments[2] title:@"YouTube playback fixture" inWindow:self.window];
        dispatch_after(dispatch_time(DISPATCH_TIME_NOW,32*NSEC_PER_SEC),dispatch_get_main_queue(),^{ exit(14); });
    }
}
static void SLChromeAfter(double seconds, dispatch_block_t block) {
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW,(int64_t)(seconds*NSEC_PER_SEC)),dispatch_get_main_queue(),block);
}
- (void)runChromeSmoke {
    SLPlaybackChrome *chrome = [[SLPlaybackChrome alloc] initWithFrame:self.window.contentView.bounds];
    chrome.autoresizingMask = NSViewWidthSizable|NSViewHeightSizable;
    [self.window.contentView addSubview:chrome];
    [self.window makeKeyAndOrderFront:nil];
    [chrome configure:@{@"title":@"Cursor fixture",@"series":@YES,@"intro":@[@0,@30]}];
    [chrome setLoading:NO];
    AVPlayer *airPlayPlayer = [AVPlayer new];
    [chrome setAirPlayPlayer:airPlayPlayer];
    NSView *picker = [chrome valueForKey:@"airPlayPicker"];
    if (picker.isHidden || [picker valueForKey:@"player"] != airPlayPlayer) exit(31);
    [chrome setAirPlayPlayer:nil];
    if (!picker.isHidden || [picker valueForKey:@"player"]) exit(32);
    [chrome setVLCAudioSyncAvailable:YES offset:-200];
    if (![[chrome valueForKey:@"vlcAudioSyncAvailable"] boolValue] ||
        [[chrome valueForKey:@"vlcAudioOffset"] integerValue] != -200) exit(33);
    [chrome setVLCAudioSyncAvailable:NO offset:0];
    SLChromeAfter(.5,^{
        [chrome setPlaying:YES];
        [chrome updateTime:2 duration:60 confirmed:YES];
        SLChromeAfter(3.55,^{
            if (![[chrome valueForKey:@"controlsHidden"] boolValue] || [[chrome valueForKey:@"skipButton"] isHidden]) exit(21);
            [chrome mouseMoved:nil];
            if ([[chrome valueForKey:@"controlsHidden"] boolValue]) exit(22);
            [chrome showMenu:@{@"title":@"Audio",@"page":@"audio",@"rows":@[]}];
            SLChromeAfter(3.35,^{
                if ([[chrome valueForKey:@"controlsHidden"] boolValue]) exit(23);
                [chrome clearMenu];
                SLChromeAfter(3.55,^{
                    if (![[chrome valueForKey:@"controlsHidden"] boolValue]) exit(24);
                    NSPanel *other = [[NSPanel alloc] initWithContentRect:NSMakeRect(30,30,200,100)
                        styleMask:NSWindowStyleMaskTitled backing:NSBackingStoreBuffered defer:NO];
                    [other makeKeyAndOrderFront:nil];
                    if ([[chrome valueForKey:@"controlsHidden"] boolValue]) exit(30);
                    [other orderOut:nil];
                    [self.window makeKeyAndOrderFront:nil];
                    [chrome setPlaying:NO];
                    SLChromeAfter(3.35,^{
                        if ([[chrome valueForKey:@"controlsHidden"] boolValue]) exit(25);
                        [self.window toggleFullScreen:nil];
                        SLChromeAfter(1.8,^{
                            if (!(self.window.styleMask&NSWindowStyleMaskFullScreen)) exit(26);
                            [chrome setPlaying:YES];
                            SLChromeAfter(3.55,^{
                                if (![[chrome valueForKey:@"controlsHidden"] boolValue]) exit(27);
                                [chrome mouseMoved:nil];
                                if ([[chrome valueForKey:@"controlsHidden"] boolValue]) exit(28);
                                [chrome invalidate];
                                [chrome removeFromSuperview];
                                puts("AppKit windowed and fullscreen fade, pointer activity, paused state, menu suspend and restart passed");
                                exit(0);
                            });
                        });
                    });
                });
            });
        });
    });
    SLChromeAfter(26,^{ exit(29); });
}
static NSButton *SLFixtureButton(NSView *view, NSString *identifier) {
    if ([view isKindOfClass:NSButton.class] && [view.identifier isEqual:identifier]) return (NSButton *)view;
    for (NSView *child in view.subviews) {
        NSButton *button = SLFixtureButton(child,identifier);
        if (button) return button;
    }
    return nil;
}
- (void)runPlaybackSmoke:(NSString *)path format:(NSString *)format {
    __weak App *weakSelf = self;
    __block BOOL ready = NO;
    __block NSUInteger confirmedSeeks = 0;
    __block BOOL creditsReached = NO;
    __block BOOL creditsClicked = NO;
    __block BOOL countdownFired = NO;
    __block BOOL sawEnd = NO;
    self.player = [[SLPlayer alloc] initWithURL:[NSURL fileURLWithPath:path] format:format title:@"Playback fixture" offset:7
        report:^(NSString *event, double time, double duration) {
            App *app = weakSelf;
            if ([event isEqual:@"failed"]) exit(2);
            if ([event isEqual:@"ended"]) {
                if (sawEnd || !creditsReached || !creditsClicked || !countdownFired || time < 23 || duration < 23) exit(11);
                sawEnd = YES;
                fprintf(stderr,"Natural end after intro seek, credits, and Watch Next countdown passed (%s)\\n",format.UTF8String);
                dispatch_after(dispatch_time(DISPATCH_TIME_NOW,200*NSEC_PER_MSEC),dispatch_get_main_queue(), ^{ exit(0); });
                return;
            }
            if ([event isEqual:@"ready"] && !ready) {
                ready = YES;
                fprintf(stderr,"fixture resumed at %.3f seconds\\n",time);
                if (fabs(time-7)>1.5) exit(7);
                [app.player updateInterface:@{@"configuration":@{@"title":@"The Library · S3 E5", @"series":@YES, @"hasNext":@YES, @"intro":@[@6,@9]},
                    @"captions":@{@"cues":@[@[@0,@20,@"This subtitle has a compact background."]], @"size":@22, @"opacity":@.62}}];
                if ([format isEqual:@"mkv"]) {
                    [app.window setContentSize:NSMakeSize(1440,900)];
                    SLMacSnapshot(app.player.view,@"player-large-retina.png");
                }
                [app.window setContentSize:NSMakeSize(900,560)];
                [app.player loadAudioTracks:^(NSArray<NSDictionary *> *tracks) {
                    if ([format isEqual:@"mkv"]) {
                        if (tracks.count < 2 || app.player.embeddedSubtitleTracks.count == 0) exit(3);
                        [app.player selectAudioTrack:[tracks.lastObject[@"id"] integerValue]];
                        [app.player selectEmbeddedSubtitle:[app.player.embeddedSubtitleTracks.lastObject[@"id"] integerValue]];
                    }
                    dispatch_after(dispatch_time(DISPATCH_TIME_NOW,400*NSEC_PER_MSEC),dispatch_get_main_queue(), ^{
                        NSButton *skip = SLFixtureButton(app.player.view,@"skip");
                        if (!skip || skip.hidden || ![skip.title isEqual:@"Skip intro"]) exit(9);
                        [skip performClick:nil];
                    });
                }];
            }
            if ([event isEqual:@"seekFailed"]) exit(4);
            if ([event isEqual:@"seeked"] && ready) {
                fprintf(stderr,"fixture seek completed at %.3f seconds\\n",time);
                double expected = confirmedSeeks==0 ? 9 : confirmedSeeks==1 ? 5 : confirmedSeeks==2 ? 10 : 18;
                if (fabs(time-expected)>1.3) exit(6);
                confirmedSeeks++;
                if (confirmedSeeks <= 2) {
                    NSUInteger sequence = confirmedSeeks+1;
                    SLChromeAfter(.30, ^{ [app.player seekTo:sequence==2 ? 5 : 10 sequence:sequence]; });
                    return;
                }
                if (confirmedSeeks == 4) return;
                NSDictionary *episodes = @{@"title":@"Season 3",@"page":@"episodes:3",@"seasonPicker":@YES,@"rows":@[
                    @{@"title":@"The Library",@"detail":@"E5 · Now playing",@"id":@"1",@"selected":@YES,
                      @"progress":@45,@"artwork":@[@"https://example.invalid/episode.jpg"]},
                    @{@"title":@"The Return",@"detail":@"E6 · Unwatched",@"id":@"2",@"artwork":@[]},
                    @{@"title":@"Optional metadata",@"id":@"3",@"artwork":NSNull.null}
                ]};
                NSDictionary *seasons = @{@"title":@"Choose season",@"page":@"seasons",@"back":@YES,@"rows":@[
                    @{@"title":@"Season 1",@"id":@"1"},@{@"title":@"Season 3",@"id":@"2",@"selected":@YES},
                    @{@"title":@"Specials",@"id":@"3"}
                ]};
                NSDictionary *loading = @{@"title":@"Episodes",@"page":@"episodes",@"rows":@[
                    @{@"title":@"Episode information is still loading.",@"kind":@"message"},
                    @{@"title":@"Check again",@"id":@"1"}
                ]};
                for (NSUInteger repeat=0;repeat<8;repeat++) {
                    for (NSDictionary *menu in @[loading,episodes,seasons]) {
                        [app.player updateInterface:@{@"menu":menu}];
                        [app.player.view layoutSubtreeIfNeeded];
                        [app.player updateInterface:@{@"dismissMenu":@YES}];
                    }
                }
                fprintf(stderr,"Native episode artwork-array, null metadata and repeat-open fixture passed (%s)\\n",format.UTF8String);
                if ([format isEqual:@"mp4"]) {
                    puts("MP4 playback, saved resume and repeated seeks passed");
                    [app.player updateInterface:@{@"configuration":@{@"title":@"Playback fixture",@"series":@YES,@"hasNext":@YES,@"outro":@17}}];
                    dispatch_async(dispatch_get_main_queue(), ^{ [app.player seekTo:18 sequence:4]; });
                    return;
                }
                SLMacSnapshot(app.player.view,@"player-900x560-retina.png");
                NSArray *panels = @[episodes,seasons,
                    @{@"title":@"Audio tracks",@"page":@"audio",@"rows":@[
                        @{@"title":@"English",@"detail":@"AAC",@"id":@"1",@"selected":@YES},
                        @{@"title":@"Commentary",@"detail":@"AC3",@"id":@"2"}]},
                    @{@"title":@"Subtitles",@"page":@"subtitles",@"rows":@[
                        @{@"title":@"Tracks",@"kind":@"section"},
                        @{@"title":@"External track",@"detail":@"Off",@"id":@"1"},
                        @{@"title":@"Embedded track",@"detail":@"English",@"id":@"2"},
                        @{@"title":@"Timing",@"kind":@"section"},
                        @{@"title":@"Delay",@"detail":@"+0.5 s",@"kind":@"step",@"decrease":@"3",@"increase":@"4"},
                        @{@"title":@"Reset delay",@"id":@"5"},
                        @{@"title":@"Auto Sync",@"id":@"6"},
                        @{@"title":@"Appearance",@"kind":@"section"},
                        @{@"title":@"Font size",@"detail":@"Medium",@"id":@"7"}]},
                    @{@"title":@"Sources",@"page":@"sources",@"rows":@[
                        @{@"title":@"1080p MKV",@"detail":@"Fixture provider",@"id":@"1",@"selected":@YES}]}];
                NSArray *names = @[@"episodes",@"seasons",@"audio",@"subtitles",@"sources"];
                for (NSUInteger i=0;i<panels.count;i++) {
                    [app.player updateInterface:@{@"menu":panels[i]}];
                    SLMacSnapshot(app.player.view,[NSString stringWithFormat:@"player-%@-retina.png",names[i]]);
                    [app.player updateInterface:@{@"dismissMenu":@YES}];
                }
                NSButton *settings = SLFixtureButton(app.player.view,@"appearance");
                if (!settings) exit(8);
                [settings performClick:nil];
                SLMacSnapshot(app.player.view,@"player-settings-retina.png");
                NSButton *appearance = SLFixtureButton(app.player.view,@"captionAppearance");
                if (!appearance) exit(8);
                [appearance performClick:nil];
                SLMacSnapshot(app.player.view,@"player-caption-appearance-retina.png");
                [settings performClick:nil];
                if (SLFixtureButton(app.player.view,@"settingsBack")) exit(8);
                puts("MKV VLC frame delivery, track discovery, switch requests, resume and repeated seeks passed");
                [app.window toggleFullScreen:nil];
                dispatch_after(dispatch_time(DISPATCH_TIME_NOW,2*NSEC_PER_SEC),dispatch_get_main_queue(), ^{
                    if (app.window.styleMask & NSWindowStyleMaskFullScreen) {
                        [app.player updateInterface:@{@"menu":episodes}];
                        SLMacSnapshot(app.player.view,@"player-episodes-fullscreen-retina.png");
                        [app.player updateInterface:@{@"dismissMenu":@YES}];
                        puts("Fullscreen episode panel fixture passed");
                    }
                    [app.player updateInterface:@{@"configuration":@{@"title":@"Playback fixture",@"series":@YES,@"hasNext":@YES,@"outro":@17}}];
                    [app.player seekTo:18 sequence:4];
                });
            }
        }];
    self.player.interfaceAction = ^(NSString *action, id value) {
        App *app = weakSelf;
        if ([action isEqual:@"credits"]) {
            if (creditsReached) exit(10);
            creditsReached = YES;
            NSButton *skip = SLFixtureButton(app.player.view,@"skip");
            if (!skip || skip.hidden || ![skip.title isEqual:@"Skip credits"]) exit(10);
            [skip performClick:nil];
        } else if ([action isEqual:@"skip-credits"]) {
            creditsClicked = YES;
            [app.player updateInterface:@{@"menu":@{@"title":@"Watch Next",@"page":@"mac-watch-next",
                @"countdown":@1,@"countdownAction":@"cancelled-fixture",@"rows":@[]}}];
            [app.player updateInterface:@{@"dismissMenu":@YES}];
            [app.player updateInterface:@{@"menu":@{@"title":@"Watch Next",@"page":@"mac-watch-next",
                @"countdown":@1,@"countdownAction":@"next-fixture",@"rows":@[
                @{@"title":@"Episode 6",@"detail":@"S3 · E6",@"id":@"next-fixture"},
                @{@"title":@"Cancel",@"id":@"cancel-fixture"}]}}];
            SLMacSnapshot(app.player.view,@"player-watch-next-retina.png");
        } else if ([action isEqual:@"select"] && [value isEqual:@"cancelled-fixture"]) {
            exit(12);
        } else if ([action isEqual:@"select"] && [value isEqual:@"next-fixture"]) {
            countdownFired = YES;
            [app.player updateInterface:@{@"dismissMenu":@YES}];
        }
    };
    self.player.localPlayback = YES;
    NSViewController *root = self.window.contentViewController;
    [root addChildViewController:self.player];
    self.player.view.frame = root.view.bounds;
    self.player.view.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable;
    [root.view addSubview:self.player.view];
    self.web.hidden = YES;
    [self.player start];
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW,36*NSEC_PER_SEC),dispatch_get_main_queue(),^{ exit(5); });
}
- (BOOL)applicationShouldTerminateAfterLastWindowClosed:(NSApplication *)sender { return YES; }
@end

int main(int argc, char **argv) {
    @autoreleasepool {
        NSApplication *application = NSApplication.sharedApplication;
        [application setActivationPolicy:NSApplicationActivationPolicyRegular];
        App *delegate = [App new];
        application.delegate = delegate;
        [application run];
    }
    return 0;
}
'''
    (out / name).write_text(source)

source = Path('native/SLDownloads.m').read_text()
old = '[support URLByAppendingPathComponent:@"Downloads" isDirectory:YES]'
if source.count(old) != 1:
    raise ValueError('iPad download storage changed')
(out / 'SLDownloads.m').write_text(source.replace(old,
    '[support URLByAppendingPathComponent:@"Stremio Lite/Downloads" isDirectory:YES]'))

icons = Path('native/SLPlaybackIcons.inc').read_text()
for old, new in {
    'UIImage': 'NSImage',
    'UIColor': 'NSColor',
    'UIFont': 'NSFont',
    'UIBezierPath': 'NSBezierPath',
    ' cornerRadius:2': ' xRadius:2 yRadius:2',
    'UIGraphicsBeginImageContextWithOptions(CGSizeMake(size,size), NO, 0);': 'NSImage *image = [[NSImage alloc] initWithSize:NSMakeSize(size,size)];\n    [image lockFocusFlipped:YES];',
    'UIGraphicsGetCurrentContext()': 'NSGraphicsContext.currentContext.CGContext',
    'NSImage *image = [UIGraphicsGetImageFromCurrentImageContext() imageWithRenderingMode:NSImageRenderingModeAlwaysTemplate];\n    UIGraphicsEndImageContext();': '[image unlockFocus];\n    image.template = YES;',
}.items():
    if old not in icons:
        raise ValueError(f'iPad icon source changed: {old}')
    icons = icons.replace(old, new)
(out / 'SLMacPlaybackIcons.inc').write_text(icons)
