"""Generate the iPhone-specific native sources from the pinned Build 58 implementation."""
from pathlib import Path
import sys

out = Path(sys.argv[1])
out.mkdir(parents=True, exist_ok=True)

for name in ("main.m", "SLPlayer.m", "SLPlaybackChrome.m"):
    source = Path("native", name).read_text()

    def change(old, new):
        global source
        if source.count(old) != 1:
            raise ValueError(f"{name}: unexpected Build 58 source marker: {old[:65]}")
        source = source.replace(old, new)

    if name == "main.m":
        change("#import <UIKit/UIKit.h>", '#import <UIKit/UIKit.h>\n#import <QuartzCore/QuartzCore.h>\n#import "SLPhoneTrailer.h"')
        change("@interface SLRootController : UIViewController", """@interface SLPhoneCapsule : UIView
@end
@implementation SLPhoneCapsule
- (UIBezierPath *)outline {
    return [UIBezierPath bezierPathWithRoundedRect:self.bounds cornerRadius:CGRectGetHeight(self.bounds) / 2];
}
- (void)layoutSubviews {
    [super layoutSubviews];
    self.layer.shadowPath = [self outline].CGPath;
}
- (BOOL)pointInside:(CGPoint)point withEvent:(UIEvent *)event {
    return [[self outline] containsPoint:point];
}
@end

@interface SLPhoneGradient : UIView
@end
@implementation SLPhoneGradient
+ (Class)layerClass { return CAGradientLayer.class; }
@end

@interface SLPhoneStatusGlass : UIVisualEffectView
@end
@implementation SLPhoneStatusGlass
- (void)layoutSubviews {
    [super layoutSubviews];
    self.maskView.frame = self.bounds;
}
@end

@interface SLRootController : UIViewController""")
        change("@property(nonatomic,weak) SLPlayer *playback;",
               "@property(nonatomic,weak) SLPlayer *playback;\n@property(nonatomic,copy) void (^phoneSafeAreaChanged)(void);")
        change("@implementation SLRootController", """@implementation SLRootController
- (void)viewSafeAreaInsetsDidChange {
    [super viewSafeAreaInsetsDidChange];
    if (self.phoneSafeAreaChanged) self.phoneSafeAreaChanged();
}""")
        change("- (UIViewController *)childViewControllerForStatusBarHidden",
               "- (UIStatusBarStyle)preferredStatusBarStyle { return UIStatusBarStyleLightContent; }\n"
               "- (UIViewController *)childViewControllerForStatusBarHidden")
        change("@property(nonatomic,strong) WKWebView *web;", """@property(nonatomic,strong) WKWebView *web;
@property(nonatomic,strong) UIStackView *phoneTabs;
@property(nonatomic,strong) UIVisualEffectView *phoneTabCapsule;
@property(nonatomic,strong) UIView *phoneTabShadow;
@property(nonatomic,strong) UIVisualEffectView *phoneStatusGlass;
@property(nonatomic,strong) UIView *phoneHomeShade;
@property(nonatomic,copy) NSString *phonePage;""")
        change("return self.playback ? UIInterfaceOrientationMaskLandscape : UIInterfaceOrientationMaskAll;",
               "return self.playback ? UIInterfaceOrientationMaskLandscape : UIInterfaceOrientationMaskPortrait;")
        change("@implementation App", """@implementation App
- (void)updatePhoneOrientation {
    SLRootController *root = (SLRootController *)self.window.rootViewController;
    [root setNeedsUpdateOfSupportedInterfaceOrientations];
    UIWindowScene *scene = self.window.windowScene;
    if (scene) {
        UIWindowSceneGeometryPreferencesIOS *geometry = [[UIWindowSceneGeometryPreferencesIOS alloc]
            initWithInterfaceOrientations:root.supportedInterfaceOrientations];
        [scene requestGeometryUpdateWithPreferences:geometry errorHandler:^(NSError *error) {
            NSLog(@"Phone orientation request: %@",error.localizedDescription);
        }];
    } else {
        [UIViewController attemptRotationToDeviceOrientation];
    }
}""")
        assert source.count("    [UIViewController attemptRotationToDeviceOrientation];") == 4
        source = source.replace("\n    [UIViewController attemptRotationToDeviceOrientation];",
                                "\n    [self updatePhoneOrientation];")
        change("    [root.view addSubview:self.web];", """    [root.view addSubview:self.web];
    const CGFloat capsuleHeight = 56;
    self.web.scrollView.contentInsetAdjustmentBehavior = UIScrollViewContentInsetAdjustmentAlways;
    root.phoneSafeAreaChanged = ^{
        App *app = weakSelf;
        if ([app.phonePage isEqual:@"detail"]) [app refreshPhoneGlass];
    };

    self.phoneStatusGlass = [[SLPhoneStatusGlass alloc] initWithEffect:nil];
    self.phoneStatusGlass.translatesAutoresizingMaskIntoConstraints = NO;
    self.phoneStatusGlass.userInteractionEnabled = NO;
    self.phoneStatusGlass.hidden = YES;
    SLPhoneGradient *statusFade = [SLPhoneGradient new];
    CAGradientLayer *statusGradient = (CAGradientLayer *)statusFade.layer;
    statusGradient.colors = @[(id)UIColor.blackColor.CGColor, (id)UIColor.blackColor.CGColor,
        (id)UIColor.clearColor.CGColor];
    statusGradient.locations = @[@0,@.76,@1];
    self.phoneStatusGlass.maskView = statusFade;
    [root.view addSubview:self.phoneStatusGlass];

    self.phoneHomeShade = [SLPhoneGradient new];
    self.phoneHomeShade.translatesAutoresizingMaskIntoConstraints = NO;
    self.phoneHomeShade.userInteractionEnabled = NO;
    self.phoneHomeShade.hidden = YES;
    CAGradientLayer *homeGradient = (CAGradientLayer *)self.phoneHomeShade.layer;
    homeGradient.colors = @[(id)UIColor.clearColor.CGColor, (id)[UIColor colorWithWhite:0 alpha:.60].CGColor];
    [root.view addSubview:self.phoneHomeShade];

    self.phoneTabShadow = [SLPhoneCapsule new];
    self.phoneTabShadow.translatesAutoresizingMaskIntoConstraints = NO;
    self.phoneTabShadow.layer.shadowColor = UIColor.blackColor.CGColor;
    self.phoneTabShadow.layer.shadowOpacity = .25;
    self.phoneTabShadow.layer.shadowRadius = 8;
    self.phoneTabShadow.layer.shadowOffset = CGSizeMake(0,3);
    self.phoneTabShadow.hidden = YES;
    [root.view addSubview:self.phoneTabShadow];

    self.phoneTabCapsule = [[UIVisualEffectView alloc] initWithEffect:nil];
    self.phoneTabCapsule.translatesAutoresizingMaskIntoConstraints = NO;
    self.phoneTabCapsule.clipsToBounds = YES;
    self.phoneTabCapsule.layer.cornerRadius = capsuleHeight / 2;
    self.phoneTabCapsule.layer.borderWidth = 1;
    self.phoneTabCapsule.layer.borderColor = [UIColor colorWithWhite:1 alpha:.18].CGColor;
    [self.phoneTabShadow addSubview:self.phoneTabCapsule];
    [NSNotificationCenter.defaultCenter addObserver:self selector:@selector(phoneTransparencyChanged:)
        name:UIAccessibilityReduceTransparencyStatusDidChangeNotification object:nil];

    self.phoneTabs = [UIStackView new];
    self.phoneTabs.translatesAutoresizingMaskIntoConstraints = NO;
    self.phoneTabs.axis = UILayoutConstraintAxisHorizontal;
    self.phoneTabs.distribution = UIStackViewDistributionFillEqually;

    NSArray *labels = @[@"Home",@"Discover",@"Library",@"Search",@"Settings",@"Downloads"];
    NSArray *symbols = @[@"house",@"safari",@"books.vertical",@"magnifyingglass",@"gearshape",@"arrow.down.to.line"];
    UIImageSymbolConfiguration *configuration =
        [UIImageSymbolConfiguration configurationWithPointSize:25 weight:UIImageSymbolWeightRegular];
    for (NSUInteger index=0;index<labels.count;index++) {
        UIButton *item = [UIButton buttonWithType:UIButtonTypeCustom];
        UIImage *icon = [UIImage systemImageNamed:symbols[index] withConfiguration:configuration];
        [item setImage:[icon imageWithRenderingMode:UIImageRenderingModeAlwaysTemplate] forState:UIControlStateNormal];
        item.layer.cornerRadius = 22;
        item.tag = index;
        item.accessibilityLabel = labels[index];
        item.contentVerticalAlignment = UIControlContentVerticalAlignmentCenter;
        item.contentHorizontalAlignment = UIControlContentHorizontalAlignmentCenter;
        [item addTarget:self action:@selector(activatePhoneTab:) forControlEvents:UIControlEventTouchUpInside];
        [self.phoneTabs addArrangedSubview:item];
    }
    [self selectPhoneTab:0];
    [self.phoneTabCapsule.contentView addSubview:self.phoneTabs];""")
        change("    UILayoutGuide *safe = root.view.safeAreaLayoutGuide;", """    UILayoutGuide *safe = root.view.safeAreaLayoutGuide;
    UILayoutGuide *capsuleContent = self.phoneTabCapsule.contentView.layoutMarginsGuide;
    self.phoneTabCapsule.contentView.directionalLayoutMargins = NSDirectionalEdgeInsetsMake(0,6,0,6);
    [NSLayoutConstraint activateConstraints:@[
        [self.phoneTabShadow.leadingAnchor constraintEqualToAnchor:safe.leadingAnchor constant:16],
        [self.phoneTabShadow.trailingAnchor constraintEqualToAnchor:safe.trailingAnchor constant:-16],
        [self.phoneTabShadow.bottomAnchor constraintEqualToAnchor:safe.bottomAnchor constant:-6],
        [self.phoneTabShadow.heightAnchor constraintEqualToConstant:capsuleHeight],
        [self.phoneTabCapsule.leadingAnchor constraintEqualToAnchor:self.phoneTabShadow.leadingAnchor],
        [self.phoneTabCapsule.trailingAnchor constraintEqualToAnchor:self.phoneTabShadow.trailingAnchor],
        [self.phoneTabCapsule.topAnchor constraintEqualToAnchor:self.phoneTabShadow.topAnchor],
        [self.phoneTabCapsule.bottomAnchor constraintEqualToAnchor:self.phoneTabShadow.bottomAnchor],
        [self.phoneStatusGlass.leadingAnchor constraintEqualToAnchor:root.view.leadingAnchor],
        [self.phoneStatusGlass.trailingAnchor constraintEqualToAnchor:root.view.trailingAnchor],
        [self.phoneStatusGlass.topAnchor constraintEqualToAnchor:root.view.topAnchor],
        [self.phoneStatusGlass.bottomAnchor constraintEqualToAnchor:safe.topAnchor constant:9],
        [self.phoneHomeShade.leadingAnchor constraintEqualToAnchor:root.view.leadingAnchor],
        [self.phoneHomeShade.trailingAnchor constraintEqualToAnchor:root.view.trailingAnchor],
        [self.phoneHomeShade.topAnchor constraintEqualToAnchor:safe.bottomAnchor],
        [self.phoneHomeShade.bottomAnchor constraintEqualToAnchor:root.view.bottomAnchor],
        [self.phoneTabs.leadingAnchor constraintEqualToAnchor:capsuleContent.leadingAnchor],
        [self.phoneTabs.trailingAnchor constraintEqualToAnchor:capsuleContent.trailingAnchor],
        [self.phoneTabs.centerYAnchor constraintEqualToAnchor:self.phoneTabCapsule.contentView.centerYAnchor],
        [self.phoneTabs.heightAnchor constraintEqualToConstant:44]
    ]];""")
        change("[self.web.topAnchor constraintEqualToAnchor:safe.topAnchor]",
               "[self.web.topAnchor constraintEqualToAnchor:root.view.topAnchor]")
        change("[self.web.bottomAnchor constraintEqualToAnchor:safe.bottomAnchor]",
               "[self.web.bottomAnchor constraintEqualToAnchor:root.view.bottomAnchor]")
        source = source.replace("self.web.hidden = YES;", "self.web.hidden = YES;\n    [self refreshPhoneGlass];")
        source = source.replace("self.web.hidden = NO;", "self.web.hidden = NO;\n    [self refreshPhoneGlass];")
        change("window.liteNativeUIKit = true;", "window.liteNativeUIKit = true; window.litePhoneNavigation = true;")
        change("- (void)updatePhoneOrientation {", """- (void)selectPhoneTab:(NSUInteger)index {
    for (UIButton *button in self.phoneTabs.arrangedSubviews) {
        BOOL selected = (NSUInteger)button.tag == index;
        button.backgroundColor = selected ? [UIColor colorWithWhite:1 alpha:.12] : UIColor.clearColor;
        button.tintColor = selected ? UIColor.whiteColor : [UIColor colorWithWhite:.56 alpha:1];
        button.accessibilityTraits = UIAccessibilityTraitButton | (selected ? UIAccessibilityTraitSelected : 0);
    }
}

- (void)activatePhoneTab:(UIButton *)item {
    NSArray *ids = @[@"homeNav",@"discoverNav",@"libNav",@"homeSearchToggle",@"settingsNav",@"nativeDownloadsNav"];
    if (item.tag < 0 || (NSUInteger)item.tag >= ids.count) return;
    [self.web evaluateJavaScript:[NSString stringWithFormat:@"document.getElementById('%@').click();",ids[item.tag]] completionHandler:nil];
}

- (void)phoneTransparencyChanged:(NSNotification *)notification {
    self.phoneTabShadow.hidden = YES;
    [self refreshPhoneGlass];
}

- (void)refreshPhoneGlass {
    BOOL hidden = self.web.hidden || !self.phonePage.length ||
        [self.phonePage isEqual:@"signInPanel"] || [self.phonePage isEqual:@"player"];
    if (!hidden && self.phoneTabShadow.hidden) {
        BOOL opaque = UIAccessibilityIsReduceTransparencyEnabled();
        self.phoneTabCapsule.effect = opaque ? nil :
            [UIBlurEffect effectWithStyle:UIBlurEffectStyleSystemUltraThinMaterialDark];
        self.phoneTabCapsule.contentView.backgroundColor = [UIColor colorWithWhite:opaque ? .075 : 0 alpha:opaque ? 1 : .17];
        self.phoneStatusGlass.effect = opaque ? nil :
            [UIBlurEffect effectWithStyle:UIBlurEffectStyleSystemThinMaterialDark];
        self.phoneStatusGlass.contentView.backgroundColor = [UIColor colorWithWhite:0 alpha:opaque ? 1 : .16];
    } else if (hidden) {
        self.phoneTabCapsule.effect = nil;
        self.phoneStatusGlass.effect = nil;
    }
    self.phoneTabShadow.hidden = hidden;
    self.phoneStatusGlass.hidden = hidden;
    self.phoneHomeShade.hidden = hidden;
    // Keep the web viewport behind the capsule and leave room to scroll past it.
    CGFloat clearance = hidden ? 0 : 70;
    BOOL detail = !hidden && [self.phonePage isEqual:@"detail"];
    UIScrollView *scrollView = self.web.scrollView;
    UIEdgeInsets safeInsets = self.window.rootViewController.view.safeAreaInsets;
    UIScrollViewContentInsetAdjustmentBehavior adjustment = detail ?
        UIScrollViewContentInsetAdjustmentNever : UIScrollViewContentInsetAdjustmentAlways;
    BOOL adjustmentChanged = scrollView.contentInsetAdjustmentBehavior != adjustment;
    CGPoint offset = scrollView.contentOffset;
    offset.y += scrollView.adjustedContentInset.top;
    scrollView.contentInsetAdjustmentBehavior = adjustment;
    UIEdgeInsets contentInset = scrollView.contentInset;
    contentInset.bottom = clearance + (detail ? safeInsets.bottom : 0);
    scrollView.contentInset = contentInset;
    if (adjustmentChanged) {
        offset.y -= scrollView.adjustedContentInset.top;
        [scrollView setContentOffset:offset animated:NO];
    }
    UIEdgeInsets indicatorInsets = scrollView.verticalScrollIndicatorInsets;
    indicatorInsets.top = detail ? safeInsets.top : 0;
    indicatorInsets.bottom = contentInset.bottom;
    scrollView.verticalScrollIndicatorInsets = indicatorInsets;
    if (detail) {
        NSString *script = [NSString stringWithFormat:
            @"document.documentElement.style.setProperty('--phone-detail-safe-top','%ldpx');",
            (long)ceil(safeInsets.top)];
        [self.web evaluateJavaScript:script completionHandler:nil];
    }
}

- (void)updatePhoneTab:(NSString *)page {
    self.phonePage = page;
    [self refreshPhoneGlass];
    NSArray *pages = @[@"homePanel",@"discover",@"libPanel",@"homeSearchPanel",@"settings",@"nativeDownloads"];
    NSUInteger index = [pages indexOfObject:page ?: @""];
    if (index != NSNotFound) {
        if (UIAccessibilityIsReduceMotionEnabled()) {
            [self selectPhoneTab:index];
        } else {
            [UIView animateWithDuration:.18 delay:0 options:UIViewAnimationOptionBeginFromCurrentState |
                UIViewAnimationOptionAllowUserInteraction animations:^{ [self selectPhoneTab:index]; } completion:nil];
        }
    }
}

- (void)updatePhoneOrientation {""")
        change("- (BOOL)application:(UIApplication *)application didFinishLaunchingWithOptions:(NSDictionary *)options {",
               "- (void)attachWindowScene:(UIWindowScene *)scene {")
        change("self.window = [[UIWindow alloc] initWithFrame:UIScreen.mainScreen.bounds];",
               "self.window = [[UIWindow alloc] initWithWindowScene:scene];")
        change("    return YES;\n}\n@end\n\nint main", """}
@end

@interface SLPhoneSceneDelegate : UIResponder <UIWindowSceneDelegate>
@property(nonatomic,strong) UIWindow *window;
@end
@implementation SLPhoneSceneDelegate
- (void)scene:(UIScene *)scene willConnectToSession:(UISceneSession *)session options:(UISceneConnectionOptions *)options {
    if (![scene isKindOfClass:UIWindowScene.class]) return;
    App *app = (App *)UIApplication.sharedApplication.delegate;
    [app attachWindowScene:(UIWindowScene *)scene];
    self.window = app.window;
}
@end

int main""")
        change("    [self.web loadFileURL:self.shellURL allowingReadAccessToURL:[self.shellURL URLByDeletingLastPathComponent]];", """    [self.web loadFileURL:self.shellURL allowingReadAccessToURL:[self.shellURL URLByDeletingLastPathComponent]];
#if TARGET_OS_SIMULATOR
    NSArray<NSString *> *arguments = NSProcessInfo.processInfo.arguments;
    NSUInteger fixture = [arguments indexOfObject:@"--phone-fixture"];
    if (fixture != NSNotFound && fixture+1 < arguments.count) {
        NSString *page = arguments[fixture+1];
        dispatch_after(dispatch_time(DISPATCH_TIME_NOW,2*NSEC_PER_SEC),dispatch_get_main_queue(), ^{
            if ([page isEqual:@"mp4"] || [page isEqual:@"mkv"]) [self runPhonePlaybackFixture:page];
            else if ([page rangeOfCharacterFromSet:NSCharacterSet.alphanumericCharacterSet.invertedSet].location == NSNotFound)
                [self.web evaluateJavaScript:[NSString stringWithFormat:@"window.phoneFixture('%@');",page] completionHandler:nil];
        });
    }
#endif""")
        change("- (void)attachWindowScene:(UIWindowScene *)scene {", """#if TARGET_OS_SIMULATOR
- (void)runPhonePlaybackFixture:(NSString *)format {
    NSURL *url = [NSBundle.mainBundle URLForResource:@"sample" withExtension:format];
    if (!url) return;
    NSString *log = [NSHomeDirectory() stringByAppendingPathComponent:@"Documents/fixture.log"];
    [NSFileManager.defaultManager createDirectoryAtPath:log.stringByDeletingLastPathComponent
        withIntermediateDirectories:YES attributes:nil error:NULL];
    __weak App *weakSelf = self;
    self.player = [[SLPlayer alloc] initWithURL:url format:format title:@"Fixture · S1 E1" offset:7
        report:^(NSString *event,double time,double duration) {
        App *app = weakSelf;
        NSString *entry = [NSString stringWithFormat:@"%@ %.3f %.3f\\n",event,time,duration];
        NSFileHandle *file = [NSFileHandle fileHandleForWritingAtPath:log];
        if (!file) [entry writeToFile:log atomically:YES encoding:NSUTF8StringEncoding error:NULL];
        else { [file seekToEndOfFile]; [file writeData:[entry dataUsingEncoding:NSUTF8StringEncoding]]; [file closeFile]; }
        if ([event isEqual:@"seeked"] && [format isEqual:@"mkv"] && app.player.embeddedSubtitleTracks.count) {
            [app.player updateInterface:@{@"captions":@{@"cues":@[]}}];
            [app.player selectEmbeddedSubtitle:[app.player.embeddedSubtitleTracks.lastObject[@"id"] integerValue]];
        }
        if ([event isEqual:@"ready"]) {
            [app.player updateInterface:@{@"configuration":@{@"title":@"Fixture · S1 E1",@"series":@YES,@"hasNext":@YES,@"intro":@[@5,@12],@"outro":@17},
                @"captions":@{@"cues":@[@[@0,@9,@"Compact subtitle fixture"],@[@9,@18,@"A second subtitle line\\nfits in landscape."]],@"opacity":@.65,@"size":@18}}];
            if ([format isEqual:@"mkv"]) {
                [app.player loadAudioTracks:^(NSArray<NSDictionary *> *tracks) {
                    if (tracks.count < 2 || !app.player.embeddedSubtitleTracks.count) return;
                    [app.player selectAudioTrack:[tracks.lastObject[@"id"] integerValue]];

                    NSFileHandle *output = [NSFileHandle fileHandleForWritingAtPath:log];
                    [output seekToEndOfFile];
                    [output writeData:[@"tracks 2 1\\n" dataUsingEncoding:NSUTF8StringEncoding]];
                    [output closeFile];
                }];
            }
            dispatch_after(dispatch_time(DISPATCH_TIME_NOW,4*NSEC_PER_SEC),dispatch_get_main_queue(),^{
                [app.player seekTo:16 sequence:1];
            });
        }
    }];
    self.player.localPlayback = YES;
    SLRootController *root = (SLRootController *)self.window.rootViewController;
    [root addChildViewController:self.player];
    self.player.view.frame = root.view.bounds;
    self.player.view.autoresizingMask = UIViewAutoresizingFlexibleWidth|UIViewAutoresizingFlexibleHeight;
    [root.view addSubview:self.player.view];
    [self.player didMoveToParentViewController:root];
    root.playback = self.player;
    self.web.hidden = YES;
    [self refreshPhoneGlass];
    [self updatePhoneOrientation];
    [self.player start];
}
#endif

- (void)attachWindowScene:(UIWindowScene *)scene {""")
        change('    if ([action isEqual:@"batteryReport"]) {','''    if ([action isEqual:@"phoneTab"]) {
        [self updatePhoneTab:String(body[@"page"])];
        return;
    }
    if ([action isEqual:@"phoneTrailer"]) {
        SLPhoneShowTrailer(self.window.rootViewController,String(body[@"video"]),String(body[@"title"]));
        return;
    }
    if ([action isEqual:@"batteryReport"]) {''')
    elif name == "SLPlayer.m":
        change('#import "SLPlaybackChrome.h"', '''#import "SLPlaybackChrome.h"
@interface SLPlaybackChrome (SLPhoneGeometry)
- (void)setPhoneVideoSize:(CGSize)size;
@end''')
        change("    self.appleLayer.frame = self.surface.bounds;\n    [CATransaction commit];",
               "    self.appleLayer.frame = self.surface.bounds;\n    [CATransaction commit];\n    [self updatePhoneVideoGeometry];")
        change("- (void)tick {", '''- (void)updatePhoneVideoGeometry {
    CGSize size = self.vlc ? self.vlc.videoSize : self.apple.currentItem.presentationSize;
    if (size.width > 0 && size.height > 0) [self.chrome setPhoneVideoSize:size];
}

- (void)tick {''')
        change("        self.ready = YES;", "        self.ready = YES;\n        [self updatePhoneVideoGeometry];")
        change('@"--no-osd", @"--avcodec-hw=any"', '@"--no-osd", @"--avcodec-hw=any", @"--no-play-and-pause"')
        change("@property(nonatomic,strong) VLCMediaPlayer *vlc;",
               "@property(nonatomic,strong) VLCMediaPlayer *vlc;\n@property(nonatomic,strong) id phoneVLCObserver;")
        change("    [self.vlc play];\n\n}", """    __weak SLPlayer *weakPlayer = self;
    self.phoneVLCObserver = [NSNotificationCenter.defaultCenter addObserverForName:VLCMediaPlayerStateChanged
        object:self.vlc queue:NSOperationQueue.mainQueue usingBlock:^(NSNotification *notification) {
        SLPlayer *player = weakPlayer;
        if (!player.ready || player.closed || notification.object != player.vlc ||
            player.vlc.state != VLCMediaPlayerStateEnded) return;
        if (player.savedDuration > 0) player.savedTime = player.savedDuration;
        [player finish:@"ended"];
    }];
    [self.vlc play];

}""")
        change("    self.closed = YES;\n    [self.probe cancel];", """    self.closed = YES;
    if (self.phoneVLCObserver) [NSNotificationCenter.defaultCenter removeObserver:self.phoneVLCObserver];
    self.phoneVLCObserver = nil;
    [self.probe cancel];""")
        change("    if (failed || (!self.ready && expired)) {", '''    if (!failed && self.ready && self.vlc && vlcState == VLCMediaPlayerStateEnded) {
        if (duration > 0 && isfinite(duration)) self.savedTime = self.savedDuration = duration;
        [self finish:@"ended"];
        return;
    }
    if (failed || (!self.ready && expired)) {''')
        change('    if (self.vlc && vlcState == VLCMediaPlayerStateEnded) {\n        [self finish:@"ended"];\n        return;\n    }','')
        change('            [player tick];\n            [player finish:@"ended"];','''            if (!player.ready || note.object != player.apple.currentItem) return;
            double end = CMTimeGetSeconds(player.apple.currentItem.duration);
            if (end > 0 && isfinite(end)) player.savedTime = player.savedDuration = end;
            [player finish:@"ended"];''')
    else:
        change("    CGFloat panelWidth = MIN(380, w*.49);", """    UIEdgeInsets insets = rotate ? UIEdgeInsetsZero : self.safeAreaInsets;
    CGFloat left = MAX(16,insets.left+8), right = MAX(16,insets.right+8);
    CGFloat top = insets.top, bottom = insets.bottom;
    CGFloat panelWidth = MIN(360,w*.49);""")
        for old, new in [
            ("CGRectMake(w-panelWidth,0,panelWidth,h)", "CGRectMake(w-panelWidth-right+8,top,panelWidth,h-top-bottom)"),
            ("CGRectMake(0,52,panelWidth,h-52)", "CGRectMake(0,52,panelWidth,h-top-bottom-52)"),
            ("CGRectMake(MAX(w-298,0),4,288,44)", "CGRectMake(MAX(w-288-right,0),top+4,288,44)"),
            ("CGRectMake(20,6,MAX(w-330,60),23)", "CGRectMake(left,top+6,MAX(w-left-right-310,60),23)"),
            ("CGRectMake(20,29,MAX(w-330,60),18)", "CGRectMake(left,top+29,MAX(w-left-right-310,60),18)"),
            ("h-58,transportWidth", "h-bottom-44,transportWidth"),
            ("CGRectMake(20,h-137,w-40,56)", "CGRectMake(left,h-bottom-97,w-left-right,44)"),
            ("CGRectMake(20,h-91,100,23)", "CGRectMake(left,h-bottom-66,100,19)"),
            ("CGRectMake(w-120,h-91,100,23)", "CGRectMake(w-right-100,h-bottom-66,100,19)"),
            ("CGRectMake(w-112,10,96,44)", "CGRectMake(w-right-96,top+10,96,44)"),
            ("CGRectMake(w-164,h*.67,144,44)", "CGRectMake(w-right-144,h*.67,144,44)"),
        ]:
            change(old,new)
        change("#import <math.h>", "#import <math.h>\n#import <AVFoundation/AVFoundation.h>\n#import <QuartzCore/QuartzCore.h>")
        change("// The 56-point gesture surface is independent of the visible 7-point track.",
               "// The 44-point gesture surface is independent of the visible 4-point track.")
        change("floor((CGRectGetHeight(bounds)-7)/2), CGRectGetWidth(bounds), 7",
               "floor((CGRectGetHeight(bounds)-4)/2), CGRectGetWidth(bounds), 4")
        change("CGSizeMake(16,16)","CGSizeMake(10,10)")
        change("CGRectMake(0,0,16,16)","CGRectMake(0,0,10,10)")
        change("    self.caption = [self label:22];", "    self.caption = [self label:18];")
        change("    self.caption.textAlignment = NSTextAlignmentCenter;", """    self.caption.textAlignment = NSTextAlignmentCenter;
    self.caption.layer.cornerRadius = 5;
    self.caption.clipsToBounds = YES;""")
        change("    [self.canvas addSubview:self.controls];", """    [self.canvas addSubview:self.controls];
    _phoneBottomGradient = [CAGradientLayer layer];
    _phoneBottomGradient.colors = @[(id)UIColor.clearColor.CGColor,
        (id)[UIColor colorWithWhite:0 alpha:.48].CGColor];
    [self.controls.layer insertSublayer:_phoneBottomGradient atIndex:0];""")
        change("h-58,transportWidth,50","h-58,transportWidth,44") if False else None
        change("h-bottom-44,transportWidth,50","h-bottom-44,transportWidth,44")
        for action in ("rewind", "forward"):
            label = "Back 10 seconds" if action == "rewind" else "Forward 10 seconds"
            change(f'label:@"{label}" size:28',f'label:@"{label}" size:24')
        change('label:@"Play" size:28','label:@"Play" size:26')
        change('SLPlayerIcon(playing ? @"pause" : @"play",28)','SLPlayerIcon(playing ? @"pause" : @"play",26)')
        change("    CGFloat position = [self.captionModel", """    _phoneBottomGradient.frame = CGRectMake(0,h-bottom-110,w,110+bottom);
    CGRect visible = CGSizeEqualToSize(_phoneVideoSize,CGSizeZero) ? self.canvas.bounds :
        AVMakeRectWithAspectRatioInsideRect(_phoneVideoSize,self.canvas.bounds);
    CGRect safeVideo = CGRectIntersection(visible,CGRectMake(left,top,w-left-right,h-top-bottom));
    if (CGRectIsEmpty(safeVideo)) safeVideo = visible;
    CGFloat position = [self.captionModel""")
        change("""    CGFloat maxWidth = w*.84;
    CGSize captionSize = [self.caption sizeThatFits:CGSizeMake(maxWidth,h*.4)];
    CGFloat width = MIN(maxWidth,captionSize.width+20), height = captionSize.height+8;
    self.caption.frame = CGRectMake((w-width)/2,h-125-height-position*18,width,height);""", """    CGFloat maxWidth = MAX(20,CGRectGetWidth(safeVideo)*.86);
    CGSize captionSize = [self.caption sizeThatFits:CGSizeMake(MAX(10,maxWidth-12),CGFLOAT_MAX)];
    CGFloat width = MIN(maxWidth,ceil(captionSize.width)+12), height = ceil(captionSize.height)+10;
    CGFloat bottomEdge = CGRectGetMaxY(safeVideo) - CGRectGetHeight(visible)*.05;
    if (!self.controls.hidden) bottomEdge = MIN(bottomEdge,CGRectGetMidY(seekTarget.frame)-10);
    CGFloat limit = CGRectGetMaxY(safeVideo)-height-2;
    CGFloat y = MAX(CGRectGetMinY(safeVideo)+2,MIN(limit,bottomEdge-height-position*14));
    self.caption.frame = CGRectMake(CGRectGetMidX(safeVideo)-width/2,y,width,height);""")
        change("- (void)reveal {", """- (void)setPhoneVideoSize:(CGSize)size {
    if (CGSizeEqualToSize(_phoneVideoSize,size)) return;
    _phoneVideoSize = size;
    [self setNeedsLayout];
}

- (void)movePhoneCaption {
    if (self.caption.hidden || UIAccessibilityIsReduceMotionEnabled()) { [self setNeedsLayout]; return; }
    [self setNeedsLayout];
    [UIView animateWithDuration:.17 delay:0 options:UIViewAnimationOptionBeginFromCurrentState
        animations:^{ [self layoutIfNeeded]; } completion:nil];
}

- (void)reveal {""")
        change("    self.controls.hidden = self.loading || !self.panel.hidden;",
               "    self.controls.hidden = self.loading || !self.panel.hidden;\n    [self movePhoneCaption];")
        change("        weakSelf.controls.hidden = YES;", "        weakSelf.controls.hidden = YES;\n        [weakSelf movePhoneCaption];")
        change("else if (self.playing) { [self.hideTimer invalidate]; self.controls.hidden = YES; }",
               "else if (self.playing) { [self.hideTimer invalidate]; self.controls.hidden = YES; [self movePhoneCaption]; }")
        change("@implementation SLPlaybackChrome", """@implementation SLPlaybackChrome {
    CAGradientLayer *_phoneBottomGradient;
    CGSize _phoneVideoSize;
    NSTimer *_phoneCountdown;
    NSUInteger _phoneCountdownRemaining;
    NSString *_phoneCountdownAction;
    BOOL _phoneCreditsSent;
}""")
        change("scheduledTimerWithTimeInterval:4 repeats:NO","scheduledTimerWithTimeInterval:3 repeats:NO")
        change('    else if ([name isEqual:@"skip"] && [self.skipButton.currentTitle isEqual:@"Skip intro"]) {','''    else if ([name isEqual:@"skip"] && ![self.skipButton.currentTitle isEqual:@"Skip intro"] &&
        ![self.metadata[@"offline"] boolValue]) {
        self.skipButton.hidden = YES;
        if (self.action) self.action([self.skipButton.currentTitle isEqual:@"Skip credits"] ? @"skip-credits" : @"play-next",@(self.time));
    }
    else if ([name isEqual:@"skip"] && [self.skipButton.currentTitle isEqual:@"Skip intro"]) {''')
        change('    if ([self.metadata[@"hasNext"] boolValue] && self.time>=threshold)', '    if ((marked || [self.metadata[@"hasNext"] boolValue]) && self.time>=threshold)')
        change('    if (!self.seeking) self.time = time;', '''    if (!self.seeking) self.time = time;
    double credits = [self creditsBoundaryForDuration:duration];
    if (!_phoneCreditsSent && self.playing && self.panel.hidden && !self.loading && !self.seeking &&
        ![self.metadata[@"offline"] boolValue] && credits > 0 && time >= credits &&
        ([self.metadata[@"hasNext"] boolValue])) {
        _phoneCreditsSent = YES;
        if (self.action) self.action(@"credits",@(time));
    }''')
        change('    self.rows = menu[@"rows"];','''    self.rows = [menu[@"rows"] isKindOfClass:NSArray.class] ? menu[@"rows"] : @[];
    [_phoneCountdown invalidate];
    _phoneCountdown = nil;
    _phoneCountdownRemaining = [menu[@"countdown"] unsignedIntegerValue];
    _phoneCountdownAction = menu[@"countdownAction"];
    if (_phoneCountdownRemaining && _phoneCountdownAction.length) {
        __weak typeof(self) weakSelf = self;
        _phoneCountdown = [NSTimer scheduledTimerWithTimeInterval:1 repeats:YES block:^(NSTimer *timer) {
            SLPlaybackChrome *view = weakSelf;
            if (!view) { [timer invalidate]; return; }
            if (--view->_phoneCountdownRemaining == 0) {
                [timer invalidate];
                if (view.action) view.action(@"select",view->_phoneCountdownAction);
            } else view.panelTitle.text = [NSString stringWithFormat:@"Watch Next · %lus",(unsigned long)view->_phoneCountdownRemaining];
        }];
    }''')
        change('- (void)clearMenu {','- (void)clearMenu {\n    [_phoneCountdown invalidate];\n    _phoneCountdown = nil;')
        change('- (void)invalidate {','- (void)invalidate {\n    [_phoneCountdown invalidate];\n    _phoneCountdown = nil;')
    (out / name).write_text(source)
