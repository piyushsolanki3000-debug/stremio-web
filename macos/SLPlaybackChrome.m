#import "SLPlaybackChrome.h"
#import "SLMacTimeline.h"
#import <QuartzCore/QuartzCore.h>
#import <AVKit/AVKit.h>
#include "SLMacPlaybackIcons.inc"

@interface SLControlFade : NSView
@property(nonatomic) BOOL top;
@end
@implementation SLControlFade
- (BOOL)isFlipped { return YES; }
- (NSView *)hitTest:(NSPoint)point { return nil; }
- (void)drawRect:(NSRect)dirtyRect {
    NSGradient *gradient = [[NSGradient alloc] initWithStartingColor:[NSColor colorWithWhite:0 alpha:.76]
        endingColor:NSColor.clearColor];
    [gradient drawInRect:self.bounds angle:self.top ? 90 : -90];
}
@end

@interface SLPanelSurface : NSView
@end
@implementation SLPanelSurface
- (void)drawRect:(NSRect)dirtyRect {
    NSBezierPath *surface = [NSBezierPath bezierPathWithRoundedRect:NSInsetRect(self.bounds,.5,.5)
        xRadius:14 yRadius:14];
    [[NSColor colorWithWhite:.075 alpha:.94] setFill];
    [surface fill];
    [[NSColor colorWithWhite:1 alpha:.16] setStroke];
    [surface stroke];
}
- (void)setFrameSize:(NSSize)size {
    [super setFrameSize:size];
    self.needsDisplay = YES;
}
@end

static NSString *SLMenuText(id value) {
    return [value isKindOfClass:NSString.class] ? value : nil;
}

static NSArray<NSURL *> *SLMenuArtworkURLs(id artwork) {
    NSArray *values = [artwork isKindOfClass:NSArray.class] ? artwork : artwork ? @[artwork] : @[];
    NSMutableArray<NSURL *> *urls = [NSMutableArray array];
    for (id value in values) {
        NSString *text = SLMenuText(value);
        NSURL *url = text.length ? [NSURL URLWithString:text] : nil;
        if ([url.scheme.lowercaseString isEqual:@"https"] && url.host.length && !url.user && !url.password) [urls addObject:url];
    }
    return urls;
}

@interface SLActionButton : NSButton
@property(nonatomic,copy) NSString *rowIdentifier;
@property(nonatomic,strong) NSColor *restingBackground;
@end
@implementation SLActionButton {
    NSTrackingArea *_hover;
}
- (void)updateTrackingAreas {
    [super updateTrackingAreas];
    if (_hover) [self removeTrackingArea:_hover];
    _hover = [[NSTrackingArea alloc] initWithRect:NSZeroRect options:NSTrackingInVisibleRect|
        NSTrackingActiveInKeyWindow|NSTrackingMouseEnteredAndExited owner:self userInfo:nil];
    [self addTrackingArea:_hover];
}
- (void)mouseEntered:(NSEvent *)event {
    if (!self.bordered && self.enabled) {
        self.wantsLayer = YES;
        self.layer.cornerRadius = 7;
        self.layer.backgroundColor = [NSColor colorWithWhite:1 alpha:.14].CGColor;
    }
}
- (void)mouseExited:(NSEvent *)event { self.layer.backgroundColor = self.restingBackground.CGColor; }
@end

@interface SLPlaybackChrome () <AVRoutePickerViewDelegate>
@property(nonatomic,copy) NSDictionary *metadata, *captionModel;
@property NSArray *cues, *cueEnds;
@property NSImageView *artwork;
@property NSTextField *titleLabel, *engine, *position, *endPosition, *preview, *caption;
@property NSView *captionPlate;
@property SLControlFade *topFade, *bottomFade;
@property NSButton *playButton, *skipButton, *saver;
@property NSStackView *tools, *transport;
@property SLMacTimeline *slider;
@property NSSlider *volume;
@property AVRoutePickerView *airPlayPicker;
@property BOOL presentingAirPlayRoutes, vlcAudioSyncAvailable;
@property NSInteger vlcAudioOffset;
@property NSTimer *hideTimer, *watchCountdown;
@property BOOL creditsRequested, watchVisible, cursorHiddenByPlayer;
@property NSTrackingArea *movement;
@property double previousVolume;
@property NSScrollView *panel;
@property NSView *panelShell;
@property NSMutableArray<NSURLSessionDataTask *> *thumbnailTasks;
@property NSCache<NSURL *, NSImage *> *menuThumbnails;
@property NSString *menuAnchor, *menuPage;
@property id menuMouseMonitor;
@property BOOL updatingMenu;
@property NSURLSessionDataTask *artworkTask;
@property id keyboard, pointerMonitor;
@property double time, duration;
@property(nonatomic) BOOL loading, introSkipped, playing, seeking, controlsHidden, appearanceMenu;
@end

@implementation SLPlaybackChrome
// AppKit owns the actual cursor visibility and restores it on pointer motion.
static __weak SLPlaybackChrome *SLCursorOwner;
- (BOOL)isFlipped { return YES; }
- (NSButton *)button:(NSString *)title action:(NSString *)action {
    SLActionButton *button = [SLActionButton new];
    button.title = title;
    button.target = self;
    button.action = @selector(pressed:);
    button.identifier = action;
    button.toolTip = title;
    button.bezelStyle = NSBezelStyleRounded;
    NSString *icon = @{@"batterySaver":@"battery", @"togglePlayback":@"play", @"close":@"close",
        @"subtitles":@"subtitles", @"audio":@"audio", @"episodes":@"episodes", @"sources":@"sources",
        @"previous":@"previous", @"rewind":@"rewind", @"forward":@"forward", @"next":@"next",
        @"fullscreen":@"arrow.up.left.and.arrow.down.right", @"appearance":@"gearshape"}[action];
    if (icon) {
        BOOL primary = [action isEqual:@"togglePlayback"];
        if ([action isEqual:@"fullscreen"] || [action isEqual:@"appearance"]) {
            NSImage *symbol = [NSImage imageWithSystemSymbolName:icon accessibilityDescription:title];
            button.image = [symbol imageWithSymbolConfiguration:[NSImageSymbolConfiguration
                configurationWithPointSize:20 weight:NSFontWeightRegular]];
        } else button.image = SLPlayerIcon(icon,primary ? 28 : 22);
        button.translatesAutoresizingMaskIntoConstraints = NO;
        [button.widthAnchor constraintEqualToConstant:42].active = YES;
        [button.heightAnchor constraintEqualToConstant:42].active = YES;
        button.imagePosition = NSImageOnly;
        button.bordered = NO;
        [button setAccessibilityLabel:title];
    }
    return button;
}
- (NSTextField *)label:(double)size {
    NSTextField *label = [NSTextField labelWithString:@""];
    label.textColor = NSColor.whiteColor;
    label.font = [NSFont systemFontOfSize:size weight:NSFontWeightSemibold];
    return label;
}
- (NSStackView *)row:(NSArray<NSView *> *)buttons {
    NSStackView *view = [NSStackView stackViewWithViews:buttons];
    view.orientation = NSUserInterfaceLayoutOrientationHorizontal;
    [self addSubview:view];
    return view;
}
- (instancetype)initWithFrame:(NSRect)frame {
    if (!(self = [super initWithFrame:frame])) return nil;
    self.appearance = [NSAppearance appearanceNamed:NSAppearanceNameDarkAqua];
    _menuThumbnails = [NSCache new];
    _menuThumbnails.countLimit = 64;
    _artwork = [NSImageView new];
    _artwork.wantsLayer = YES;
    _artwork.layer.backgroundColor = NSColor.blackColor.CGColor;
    _artwork.imageScaling = NSImageScaleProportionallyUpOrDown;
    [self addSubview:_artwork];
    _topFade = [SLControlFade new];
    _topFade.top = YES;
    _bottomFade = [SLControlFade new];
    [self addSubview:_topFade];
    [self addSubview:_bottomFade];
    _titleLabel = [self label:16];
    _engine = [self label:11];
    _position = [self label:13];
    _endPosition = [self label:13];
    _preview = [self label:13];
    for (NSTextField *time in @[_position,_endPosition,_preview])
        time.font = [NSFont monospacedDigitSystemFontOfSize:13 weight:NSFontWeightMedium];
    _endPosition.alignment = NSTextAlignmentRight;
    _preview.alignment = NSTextAlignmentCenter;
    _preview.drawsBackground = YES;
    _preview.backgroundColor = [NSColor colorWithWhite:0 alpha:.8];
    _preview.hidden = YES;
    _caption = [NSTextField wrappingLabelWithString:@""];
    _caption.textColor = NSColor.whiteColor;
    _caption.alignment = NSTextAlignmentCenter;
    _caption.maximumNumberOfLines = 0;
    _caption.lineBreakMode = NSLineBreakByWordWrapping;
    _caption.cell.usesSingleLineMode = NO;
    _caption.cell.wraps = YES;
    _caption.cell.scrollable = NO;
    _caption.drawsBackground = NO;
    _captionPlate = [NSView new];
    _captionPlate.wantsLayer = YES;
    _captionPlate.layer.cornerRadius = 5;
    _captionPlate.hidden = YES;
    [_captionPlate addSubview:_caption];
    for (NSView *element in @[_titleLabel,_engine,_position,_endPosition,_captionPlate]) [self addSubview:element];
    _saver = [self button:@"Battery Saver" action:@"batterySaver"];
    _tools = [self row:@[_saver,[self button:@"Subtitles" action:@"subtitles"],[self button:@"Audio" action:@"audio"],
        [self button:@"Episodes" action:@"episodes"],[self button:@"Sources" action:@"sources"],
        [self button:@"Playback settings" action:@"appearance"],[self button:@"Full Screen" action:@"fullscreen"],[self button:@"Close" action:@"close"]]];
    _playButton = [self button:@"Play" action:@"togglePlayback"];
    _transport = [self row:@[[self button:@"Previous" action:@"previous"],[self button:@"−10 s" action:@"rewind"],
        _playButton,[self button:@"+10 s" action:@"forward"],[self button:@"Next" action:@"next"]]];
    _slider = [SLMacTimeline new];
    _slider.toolTip = @"Seek through playback";
    [self addSubview:_slider];
    [self addSubview:_preview];
    __weak typeof(self) weakTimeline = self;
    _slider.preview = ^(double time, BOOL visible) {
        SLPlaybackChrome *view = weakTimeline;
        view.preview.hidden = !visible;
        if (visible) {
            view.preview.stringValue = SLPlaybackTimestamp(time);
            NSRect track = view.slider.frame;
            double x = NSMinX(track)+7+(NSWidth(track)-14)*time/MAX(1,view.duration);
            view.preview.frame = NSMakeRect(MAX(8,MIN(NSWidth(view.bounds)-90,x-40)),NSMinY(track)-24,80,21);
        }
        [view revealControls];
    };
    _slider.commit = ^(double time) { [weakTimeline requestSeek:time]; };
    _volume = [NSSlider sliderWithValue:1 minValue:0 maxValue:1 target:self action:@selector(volumeChanged:)];
    _volume.toolTip = @"Playback volume";
    [self addSubview:_volume];
    _airPlayPicker = [[AVRoutePickerView alloc] initWithFrame:NSZeroRect];
    _airPlayPicker.delegate = self;
    _airPlayPicker.routePickerButtonBordered = NO;
    _airPlayPicker.toolTip = @"Choose an AirPlay output";
    [_airPlayPicker setRoutePickerButtonColor:NSColor.whiteColor forState:AVRoutePickerViewButtonStateNormal];
    _airPlayPicker.hidden = YES;
    [self addSubview:_airPlayPicker];
    _skipButton = [self button:@"Skip intro" action:@"skip"];
    _skipButton.bordered = NO;
    _skipButton.wantsLayer = YES;
    _skipButton.layer.cornerRadius = 8;
    ((SLActionButton *)_skipButton).restingBackground = [NSColor colorWithWhite:.08 alpha:.92];
    _skipButton.layer.backgroundColor = ((SLActionButton *)_skipButton).restingBackground.CGColor;
    _skipButton.contentTintColor = NSColor.whiteColor;
    [self addSubview:_skipButton];
    _skipButton.hidden = YES;
    __weak typeof(self) weakSelf = self;
    _keyboard = [NSEvent addLocalMonitorForEventsMatchingMask:NSEventMaskKeyDown handler:^NSEvent *(NSEvent *event) {
        SLPlaybackChrome *view = weakSelf;
        if (!view.window.isKeyWindow || event.modifierFlags & (NSEventModifierFlagCommand|NSEventModifierFlagControl|NSEventModifierFlagOption)) return event;
        if ([view.window.firstResponder isKindOfClass:NSTextView.class]) return event;
        if (view.panel && event.keyCode != 53) {
            if (event.keyCode == 48 || event.keyCode == 36 || event.keyCode == 49) return event;
            return nil;
        }
        [view revealControls];
        switch (event.keyCode) {
            case 49: if (view.action) view.action(@"togglePlayback", nil); return nil;
            case 123: [view requestSeek:view.time-10]; return nil;
            case 124: [view requestSeek:view.time+10]; return nil;
            case 126: [view changeVolume:.05]; return nil;
            case 125: [view changeVolume:-.05]; return nil;
            case 3: [view.window toggleFullScreen:nil]; return nil;
            case 46: [view toggleMute]; return nil;
            case 53:
                if (view.panel) [view dismissPanel];
                else if (view.window.styleMask & NSWindowStyleMaskFullScreen) [view.window toggleFullScreen:nil];
                else if (view.action) view.action(@"close",nil);
                return nil;
        }
        return event;
    }];
    _pointerMonitor = [NSEvent addLocalMonitorForEventsMatchingMask:
        NSEventMaskMouseMoved|NSEventMaskLeftMouseDragged|NSEventMaskRightMouseDragged|
        NSEventMaskOtherMouseDragged|NSEventMaskLeftMouseDown|NSEventMaskLeftMouseUp|NSEventMaskScrollWheel
        handler:^NSEvent *(NSEvent *event) {
        SLPlaybackChrome *view = weakSelf;
        if (view.window && event.window == view.window &&
            NSPointInRect([view convertPoint:event.locationInWindow fromView:nil],view.bounds))
            [view revealControls];
        return event;
    }];
    NSNotificationCenter *notifications = NSNotificationCenter.defaultCenter;
    for (NSNotificationName name in @[NSWindowDidResignKeyNotification,NSWindowDidBecomeKeyNotification,
        NSApplicationDidResignActiveNotification,NSApplicationDidBecomeActiveNotification])
        [notifications addObserver:self selector:@selector(playerFocusChanged:) name:name object:nil];
    [self setLoading:YES];
    return self;
}
- (void)layout {
    [super layout];
    CGFloat width = self.bounds.size.width, height = self.bounds.size.height;
    self.artwork.frame = self.bounds;
    const CGFloat margin = 24;
    CGFloat toolsWidth = self.tools.fittingSize.width;
    self.topFade.frame = NSMakeRect(0,0,width,108);
    self.bottomFade.frame = NSMakeRect(0,height-144,width,144);
    self.tools.frame = NSMakeRect(width-margin-toolsWidth,9,toolsWidth,42);
    self.titleLabel.frame = NSMakeRect(margin,14,MAX(65,width-toolsWidth-3*margin),23);
    self.engine.frame = NSMakeRect(margin,39,MAX(65,width-toolsWidth-3*margin),17);
    CGFloat transportWidth = self.transport.fittingSize.width;
    self.transport.frame = NSMakeRect((width-transportWidth)/2,height-54,transportWidth,42);
    self.slider.frame = NSMakeRect(margin-7,height-116,width-2*margin+14,32);
    self.position.frame = NSMakeRect(margin,height-86,120,19);
    self.endPosition.frame = NSMakeRect(width-margin-120,height-86,120,19);
    self.volume.frame = NSMakeRect(width-margin-100,height-47,100,24);
    self.airPlayPicker.frame = NSMakeRect(margin,height-54,40,42);
    self.skipButton.frame = NSMakeRect(width-margin-142,height-182,142,34);
    [self layoutCaption];
    if (self.panel) {
        CGFloat panelWidth = MIN(324,MAX(1,width-24));
        NSView *anchor = [self activeMenuButton];
        CGFloat right = anchor ? NSMaxX([anchor convertRect:anchor.bounds toView:self]) : width-12;
        CGFloat left = MAX(12,MIN(width-panelWidth-12,right-panelWidth));
        self.panel.documentView.frame = NSMakeRect(0,0,panelWidth,NSHeight(self.panel.documentView.frame));
        CGFloat panelHeight = MIN(NSHeight(self.panel.documentView.frame), MAX(1,height-160));
        self.panelShell.frame = NSMakeRect(left,57,panelWidth,panelHeight);
        self.panel.frame = self.panelShell.bounds;
    }
}
- (void)configure:(NSDictionary *)metadata {
    self.metadata = metadata;
    if ([self.menuPage isEqual:@"mac-settings"]) [self showPlaybackSettings];
    self.titleLabel.stringValue = metadata[@"title"] ?: @"";
    [self updateBatterySaver:[metadata[@"batterySaver"] boolValue] announce:NO];
    for (NSView *button in self.tools.arrangedSubviews) {
        if ([button.identifier isEqual:@"episodes"]) button.hidden = ![metadata[@"series"] boolValue];
        if ([button.identifier isEqual:@"sources"]) button.hidden = [metadata[@"offline"] boolValue];
    }
    self.needsLayout = YES;
    if (!self.loading) return;
    NSArray *images = metadata[@"artworkCandidates"];
    if (!images.count && [metadata[@"artwork"] length]) images = @[metadata[@"artwork"]];
    [self.artworkTask cancel];
    [self loadArtwork:images index:0];
}
- (void)loadArtwork:(NSArray *)urls index:(NSUInteger)index {
    if (index >= urls.count || !self.loading) return;
    NSURL *url = [NSURL URLWithString:urls[index]];
    if (![url.scheme.lowercaseString isEqual:@"https"] || url.user || url.password) { [self loadArtwork:urls index:index+1]; return; }
    __weak typeof(self) weakSelf = self;
    self.artworkTask = [NSURLSession.sharedSession dataTaskWithURL:url completionHandler:^(NSData *data, NSURLResponse *response, NSError *error) {
        if (error.code == NSURLErrorCancelled) return;
        NSImage *image = data.length <= 8*1024*1024 ? [[NSImage alloc] initWithData:data] : nil;
        dispatch_async(dispatch_get_main_queue(), ^{
            if (!weakSelf.loading) return;
            if (image) weakSelf.artwork.image = image;
            else [weakSelf loadArtwork:urls index:index+1];
        });
    }];
    [self.artworkTask resume];
}
- (void)updateBatterySaver:(BOOL)enabled announce:(BOOL)announce { self.saver.image = SLPlayerIcon(enabled ? @"batteryOn" : @"battery",22);
    [self.saver setAccessibilityValue:enabled ? @"On" : @"Off"]; }
- (void)setEngineIndicator:(NSString *)engine { self.engine.stringValue = engine ?: @""; }
- (void)updateTrackingAreas {
    [super updateTrackingAreas];
    if (self.movement) [self removeTrackingArea:self.movement];
    self.movement = [[NSTrackingArea alloc] initWithRect:NSZeroRect options:NSTrackingMouseMoved|
        NSTrackingMouseEnteredAndExited|NSTrackingActiveInKeyWindow|NSTrackingInVisibleRect owner:self userInfo:nil];
    [self addTrackingArea:self.movement];
}
- (void)mouseMoved:(NSEvent *)event { [self revealControls]; }
- (void)mouseEntered:(NSEvent *)event { [self revealControls]; }
- (void)mouseExited:(NSEvent *)event { [self revealControls]; }

- (void)restorePlayerCursor {
    if (!self.cursorHiddenByPlayer) return;
    self.cursorHiddenByPlayer = NO;
    if (!SLCursorOwner || SLCursorOwner == self) {
        [NSCursor setHiddenUntilMouseMoves:NO];
        SLCursorOwner = nil;
    }
}

- (void)viewWillMoveToWindow:(NSWindow *)newWindow {
    if (newWindow != self.window) {
        [self restorePlayerCursor];
        [self.hideTimer invalidate];
        self.hideTimer = nil;
    }
    [super viewWillMoveToWindow:newWindow];
}

- (void)playerFocusChanged:(NSNotification *)notification {
    if (notification.object != self.window && notification.object != NSApp) return;
    [self revealControls];
}

- (NSArray<NSView *> *)regularControls {
    return @[self.tools,self.titleLabel,self.engine,self.topFade,self.slider,self.transport,
             self.position,self.endPosition,self.volume,self.bottomFade,self.airPlayPicker];
}

- (void)setControlsHidden:(BOOL)hidden {
    _controlsHidden = hidden;
    NSArray<NSView *> *controls = [self regularControls];
    if (!hidden) {
        [NSAnimationContext runAnimationGroup:^(NSAnimationContext *context) {
            context.duration = 0;
            NSUInteger index = 0;
            for (NSView *view in controls) {
                [view.animator setAlphaValue:1];
                view.alphaValue = 1;
                view.hidden = (self.loading && index >= 4) || (view == self.airPlayPicker && !self.airPlayPicker.player);
                index++;
            }
        } completionHandler:nil];
    } else {
        self.preview.hidden = YES;
        [NSAnimationContext runAnimationGroup:^(NSAnimationContext *context) {
            context.duration = .17;
            for (NSView *view in controls) [view.animator setAlphaValue:0];
        } completionHandler:^{
            if (self.controlsHidden) for (NSView *view in controls) view.hidden = YES;
        }];
    }
    self.needsLayout = YES;
}

- (void)setAirPlayPlayer:(AVPlayer *)player {
    self.airPlayPicker.player = player;
    if (!player) self.presentingAirPlayRoutes = NO;
    self.airPlayPicker.hidden = !player || self.loading || self.controlsHidden;
}

- (void)routePickerViewWillBeginPresentingRoutes:(AVRoutePickerView *)picker {
    self.presentingAirPlayRoutes = YES;
    [self revealControls];
}

- (void)routePickerViewDidEndPresentingRoutes:(AVRoutePickerView *)picker {
    self.presentingAirPlayRoutes = NO;
    [self revealControls];
}

- (BOOL)canHideControls {
    return self.playing && !self.loading && !self.presentingAirPlayRoutes && (!self.panel || self.watchVisible) && !self.seeking &&
        !self.slider.dragging && self.window.isKeyWindow && NSApp.isActive;
}

- (void)revealControls {
    [self restorePlayerCursor];
    if (self.controlsHidden) self.controlsHidden = NO;
    [self.hideTimer invalidate];
    self.hideTimer = nil;
    if (![self canHideControls]) return;
    __weak typeof(self) weakSelf = self;
    self.hideTimer = [NSTimer timerWithTimeInterval:3 repeats:NO block:^(NSTimer *timer) {
        SLPlaybackChrome *view = weakSelf;
        if (!view || ![view canHideControls]) return;
        if (NSEvent.pressedMouseButtons) { [view revealControls]; return; }
        NSPoint pointer = [view convertPoint:view.window.mouseLocationOutsideOfEventStream fromView:nil];
        if (NSPointInRect(pointer,view.bounds)) {
            [SLCursorOwner restorePlayerCursor];
            SLCursorOwner = view;
            view.cursorHiddenByPlayer = YES;
            [NSCursor setHiddenUntilMouseMoves:YES];
        }
        view.controlsHidden = YES;
    }];
    self.hideTimer.tolerance = .05;
    [NSRunLoop.mainRunLoop addTimer:self.hideTimer forMode:NSRunLoopCommonModes];
}
- (void)setLoading:(BOOL)loading {
    _loading = loading;
    self.artwork.hidden = !loading;
    self.controlsHidden = NO;
    if (!loading) [self.artworkTask cancel];
    [self revealControls];
}
- (void)showPlaybackFailure { [self setLoading:NO]; self.engine.stringValue = @"Playback failed · choose Sources to retry"; }
- (void)setPlaying:(BOOL)playing {
    _playing = playing;
    self.playButton.image = SLPlayerIcon(playing ? @"pause" : @"play",28);
    [self.playButton setAccessibilityLabel:playing ? @"Pause" : @"Play"];
    if (!playing) self.skipButton.hidden = YES;
    [self revealControls];
}
- (void)requestSeek:(double)time {
    if (self.duration <= 0 || !self.action) return;
    double target = MAX(0,MIN(self.duration,time));
    self.seeking = YES;
    self.slider.fraction = target / self.duration;
    self.position.stringValue = SLPlaybackTimestamp(target);
    [self revealControls];
    self.action(@"seek",@(target));
}
- (void)volumeChanged:(NSSlider *)sender { if (self.action) self.action(@"volume",@(sender.doubleValue)); }
- (void)changeVolume:(double)delta {
    self.volume.doubleValue = MAX(0,MIN(1,self.volume.doubleValue+delta));
    [self volumeChanged:self.volume];
}
- (void)toggleMute {
    if (self.volume.doubleValue > 0) {
        self.previousVolume = self.volume.doubleValue;
        self.volume.doubleValue = 0;
    } else self.volume.doubleValue = self.previousVolume > 0 ? self.previousVolume : 1;
    [self volumeChanged:self.volume];
}
- (void)mouseDown:(NSEvent *)event {
    [self revealControls];
    if (event.clickCount == 2) [self.window toggleFullScreen:nil];
}
- (void)setBufferedTime:(double)time {
    self.slider.bufferedFraction = self.duration > 0 ? time/self.duration : 0;
}
- (void)pressed:(SLActionButton *)sender {
    NSString *action = sender.identifier;
    [self revealControls];
    if ([@[@"episodes",@"subtitles",@"audio",@"sources",@"appearance"] containsObject:action]) {
        if ([self.menuAnchor isEqual:action] && self.panel) { [self dismissPanel]; return; }
        if (self.panel) [self dismissPanel];
        self.menuAnchor = action;
        if ([action isEqual:@"appearance"]) { [self showPlaybackSettings]; return; }
    }
    if ([action isEqual:@"captionAppearance"]) { [self showAppearance]; return; }
    if ([action isEqual:@"audioSync"]) { [self showVLCAudioSync]; return; }
    if ([action isEqual:@"audioEarlier"] || [action isEqual:@"audioLater"] || [action isEqual:@"audioSyncReset"]) {
        NSInteger offset = [action isEqual:@"audioSyncReset"] ? 0 :
            self.vlcAudioOffset + ([action isEqual:@"audioEarlier"] ? -100 : 100);
        if (self.vlcAudioSyncAvailable && self.action)
            self.action(@"audioSyncOffset",[action isEqual:@"audioSyncReset"] ? NSNull.null : @(MAX(-5000,MIN(5000,offset))));
        return;
    }
    if ([action isEqual:@"settingsBack"]) { [self showPlaybackSettings]; return; }
    if ([action isEqual:@"mute"]) { [self toggleMute]; [self refreshVolumeButton:sender];
        for (NSView *view in sender.superview.subviews)
            if ([view isKindOfClass:NSSlider.class]) [(NSSlider *)view setDoubleValue:self.volume.doubleValue];
        return; }
    if ([action isEqual:@"dismissMenu"]) { [self dismissPanel]; return; }
    if ([action isEqual:@"appearanceChoice"]) { [self changeAppearance:sender.rowIdentifier]; return; }
    if ([action isEqual:@"fullscreen"]) { [self.window toggleFullScreen:nil]; return; }
    if ([action isEqual:@"rewind"] || [action isEqual:@"forward"]) {
        [self requestSeek:self.time + ([action isEqual:@"rewind"] ? -10 : 10)]; return;
    }
    if ([action isEqual:@"skip"] && ![sender.title isEqual:@"Skip intro"] && ![self.metadata[@"offline"] boolValue]) {
        sender.hidden = YES;
        if (self.action) self.action([sender.title isEqual:@"Skip credits"] ? @"skip-credits" : @"play-next",@(self.time));
        return;
    }
    if ([action isEqual:@"skip"] && [sender.title isEqual:@"Skip intro"]) {
        self.introSkipped = YES; sender.hidden = YES;
        [self requestSeek:[[self introMarker].lastObject doubleValue]]; return;
    }
    if ([action isEqual:@"select"]) { if (self.action) self.action(action,sender.rowIdentifier); return; }
    if (self.action) self.action(action,[action isEqual:@"skip"] ? @(self.time) : nil);
}
- (NSView *)activeMenuButton {
    for (NSView *button in self.tools.arrangedSubviews)
        if ([button.identifier isEqual:self.menuAnchor]) return button;
    return nil;
}

- (SLActionButton *)menuButton:(NSString *)label action:(NSString *)action selected:(BOOL)selected {
    SLActionButton *button = (SLActionButton *)[self button:label action:action];
    button.bordered = NO;
    button.alignment = NSTextAlignmentLeft;
    button.font = [NSFont systemFontOfSize:13 weight:selected ? NSFontWeightSemibold : NSFontWeightRegular];
    button.contentTintColor = selected ? NSColor.whiteColor : NSColor.labelColor;
    [button setAccessibilityLabel:label];
    [button.heightAnchor constraintGreaterThanOrEqualToConstant:27].active = YES;
    return button;
}

- (NSTextField *)menuText:(NSString *)title secondary:(BOOL)secondary {
    NSTextField *text = [self label:12];
    text.stringValue = title;
    if (secondary) text.textColor = NSColor.secondaryLabelColor;
    return text;
}

- (void)captionOpacityChanged:(NSSlider *)slider {
    [NSUserDefaults.standardUserDefaults setDouble:slider.doubleValue forKey:@"macCaptionBackground"];
    [self layoutCaption];
}

- (void)refreshVolumeButton:(SLActionButton *)button {
    button.title = self.volume.doubleValue > 0 ? @"Mute" : @"Unmute";
    [button setAccessibilityLabel:button.title];
}

- (void)menuVolumeChanged:(NSSlider *)slider {
    self.volume.doubleValue = slider.doubleValue;
    [self volumeChanged:self.volume];
    [self refreshVolumeButton:(SLActionButton *)[slider.superview viewWithTag:501]];
}

- (NSView *)menuVolumeRow {
    SLActionButton *mute = [self menuButton:@"" action:@"mute" selected:NO];
    mute.tag = 501;
    [self refreshVolumeButton:mute];
    NSSlider *level = [NSSlider sliderWithValue:self.volume.doubleValue minValue:0 maxValue:1
        target:self action:@selector(menuVolumeChanged:)];
    [level setAccessibilityLabel:@"Playback volume"];
    [level.widthAnchor constraintEqualToConstant:126].active = YES;
    return [NSStackView stackViewWithViews:@[mute,level]];
}

- (void)loadMenuThumbnail:(NSImageView *)thumbnail urls:(NSArray<NSURL *> *)urls index:(NSUInteger)index {
    if (index >= urls.count || !thumbnail || !self.panel) return;
    NSURL *url = urls[index];
    NSImage *cached = [self.menuThumbnails objectForKey:url];
    if (cached) { thumbnail.image = cached; return; }
    __weak typeof(self) weakSelf = self;
    __weak NSImageView *weakThumbnail = thumbnail;
    __weak NSView *shell = self.panelShell;
    NSURLSessionDataTask *task = [NSURLSession.sharedSession dataTaskWithURL:url
        completionHandler:^(NSData *data, NSURLResponse *response, NSError *error) {
        if (error.code == NSURLErrorCancelled) return;
        NSImage *image = !error && data.length && data.length <= 2*1024*1024 ? [[NSImage alloc] initWithData:data] : nil;
        dispatch_async(dispatch_get_main_queue(), ^{
            SLPlaybackChrome *view = weakSelf;
            if (!shell || view.panelShell != shell || !weakThumbnail) return;
            if (image) {
                [view.menuThumbnails setObject:image forKey:url];
                weakThumbnail.image = image;
            } else [view loadMenuThumbnail:weakThumbnail urls:urls index:index+1];
        });
    }];
    [self.thumbnailTasks addObject:task];
    [task resume];
}

- (void)showMenu:(NSDictionary *)menu {
    if (!NSThread.isMainThread) {
        dispatch_async(dispatch_get_main_queue(), ^{ [self showMenu:menu]; });
        return;
    }
    NSString *page = SLMenuText(menu[@"page"]) ?: @"";
    if (!self.menuAnchor) {
        NSString *candidate = [page componentsSeparatedByString:@":"].firstObject;
        if ([candidate isEqual:@"seasons"]) candidate = @"episodes";
        if ([@[@"episodes",@"audio",@"subtitles",@"sources"] containsObject:candidate]) self.menuAnchor = candidate;
    }
    NSString *anchor = self.menuAnchor;
    self.updatingMenu = YES;
    [self clearMenu];
    self.menuAnchor = anchor;
    self.menuPage = page;
    self.updatingMenu = NO;
    self.thumbnailTasks = [NSMutableArray array];
    self.panelShell = [SLPanelSurface new];
    self.panelShell.wantsLayer = YES;
    self.panelShell.layer.cornerRadius = 14;
    self.panelShell.layer.shadowColor = NSColor.blackColor.CGColor;
    self.panelShell.layer.shadowOpacity = .45;
    self.panelShell.layer.shadowRadius = 12;
    self.panelShell.layer.shadowOffset = CGSizeMake(0,-4);
    self.panel = [NSScrollView new];
    self.panel.wantsLayer = YES;
    self.panel.layer.cornerRadius = 14;
    self.panel.layer.masksToBounds = YES;
    self.panel.hasVerticalScroller = YES;
    self.panel.scrollerStyle = NSScrollerStyleOverlay;
    self.panel.autohidesScrollers = YES;
    self.panel.drawsBackground = NO;
    NSStackView *list = [NSStackView new];
    list.orientation = NSUserInterfaceLayoutOrientationVertical;
    list.alignment = NSLayoutAttributeLeading;
    list.spacing = 4;
    list.edgeInsets = NSEdgeInsetsMake(12,14,12,14);
    NSString *title = SLMenuText(menu[@"title"]) ?: @"Playback";
    NSTextField *heading = [self label:16];
    heading.stringValue = [page hasPrefix:@"episodes:"] ? @"Episodes" : title;
    [list addArrangedSubview:heading];
    if ([menu[@"back"] respondsToSelector:@selector(boolValue)] && [menu[@"back"] boolValue])
        [list addArrangedSubview:[self menuButton:@"‹  Back" action:@"menuBack" selected:NO]];
    if ([menu[@"seasonPicker"] respondsToSelector:@selector(boolValue)] && [menu[@"seasonPicker"] boolValue]) {
        SLActionButton *season = [self menuButton:[title stringByAppendingString:@"  ▾"] action:@"seasons" selected:NO];
        [list addArrangedSubview:season];
    }
    NSArray *rows = [menu[@"rows"] isKindOfClass:NSArray.class] ? menu[@"rows"] : @[];
    NSView *current = nil;
    for (id value in rows) {
        if (![value isKindOfClass:NSDictionary.class]) continue;
        NSDictionary *row = value;
        NSString *label = SLMenuText(row[@"label"]) ?: SLMenuText(row[@"title"]) ?: @"";
        NSString *detail = SLMenuText(row[@"detail"]) ?: SLMenuText(row[@"subtitle"]);
        NSString *kind = SLMenuText(row[@"kind"]);
        NSString *identifier = SLMenuText(row[@"id"]);
        if ([kind isEqual:@"section"] || [kind isEqual:@"message"] || !identifier && ![kind isEqual:@"step"]) {
            NSTextField *text = [self label:[kind isEqual:@"section"] ? 12 : 11];
            text.textColor = NSColor.secondaryLabelColor;
            text.stringValue = detail.length ? [NSString stringWithFormat:@"%@ · %@",label,detail] : label;
            [list addArrangedSubview:text];
            continue;
        }
        if ([kind isEqual:@"step"]) {
            NSTextField *readout = [self label:12];
            readout.stringValue = detail.length ? [NSString stringWithFormat:@"%@  %@",label,detail] : label;
            SLActionButton *minus = [self menuButton:@"−" action:@"select" selected:NO];
            SLActionButton *plus = [self menuButton:@"+" action:@"select" selected:NO];
            minus.rowIdentifier = SLMenuText(row[@"decrease"]);
            plus.rowIdentifier = SLMenuText(row[@"increase"]);
            minus.enabled = minus.rowIdentifier.length > 0;
            plus.enabled = plus.rowIdentifier.length > 0;
            [list addArrangedSubview:[NSStackView stackViewWithViews:@[readout,minus,plus]]];
            continue;
        }
        BOOL selected = [row[@"selected"] respondsToSelector:@selector(boolValue)] && [row[@"selected"] boolValue];
        SLActionButton *button = [self menuButton:selected ? [@"✓  " stringByAppendingString:label] : label
            action:@"select" selected:selected];
        button.rowIdentifier = identifier;
        if ([identifier hasPrefix:@"mac:"]) button.identifier = [identifier substringFromIndex:4];
        else if ([identifier containsString:@":"] && [page isEqual:@"mac-appearance"]) button.identifier = @"appearanceChoice";
        NSStackView *copy = [NSStackView stackViewWithViews:@[button]];
        copy.orientation = NSUserInterfaceLayoutOrientationVertical;
        copy.alignment = NSLayoutAttributeLeading;
        copy.spacing = 1;
        if (detail.length) {
            NSTextField *secondary = [self label:11];
            secondary.textColor = NSColor.secondaryLabelColor;
            secondary.stringValue = detail;
            [copy addArrangedSubview:secondary];
        }
        NSArray<NSURL *> *urls = SLMenuArtworkURLs(row[@"artwork"]);
        NSView *entry = copy;
        CGFloat rowWidth = MIN(270,MAX(120,NSWidth(self.bounds)-57));
        [button.widthAnchor constraintLessThanOrEqualToConstant:urls.count ? rowWidth-64 : rowWidth].active = YES;
        if (urls.count) {
            NSImageView *thumbnail = [NSImageView new];
            thumbnail.imageScaling = NSImageScaleProportionallyUpOrDown;
            thumbnail.image = [NSImage imageWithSystemSymbolName:@"film" accessibilityDescription:nil];
            [thumbnail.widthAnchor constraintEqualToConstant:60].active = YES;
            [thumbnail.heightAnchor constraintEqualToConstant:35].active = YES;
            entry = [NSStackView stackViewWithViews:@[thumbnail,copy]];
            [self loadMenuThumbnail:thumbnail urls:urls index:0];
        }
        if ([row[@"progress"] respondsToSelector:@selector(doubleValue)] && [row[@"progress"] doubleValue] > 0) {
            NSProgressIndicator *progress = [NSProgressIndicator new];
            progress.indeterminate = NO;
            progress.controlSize = NSControlSizeSmall;
            progress.maxValue = 100;
            progress.doubleValue = MIN([row[@"progress"] doubleValue],100);
            [progress.widthAnchor constraintEqualToConstant:100].active = YES;
            [copy addArrangedSubview:progress];
        }
        if (selected && [page hasPrefix:@"episodes:"]) current = entry;
        [list addArrangedSubview:entry];
    }
    if ([page isEqual:@"audio"]) [list addArrangedSubview:[self menuVolumeRow]];
    if ([page isEqual:@"mac-appearance"]) {
        NSNumber *opacity = [NSUserDefaults.standardUserDefaults objectForKey:@"macCaptionBackground"] ?: @.62;
        NSSlider *slider = [NSSlider sliderWithValue:opacity.doubleValue minValue:0 maxValue:1
            target:self action:@selector(captionOpacityChanged:)];
        [slider setAccessibilityLabel:@"Caption background opacity"];
        [slider.widthAnchor constraintEqualToConstant:115].active = YES;
        [list addArrangedSubview:[NSStackView stackViewWithViews:@[[self menuText:@"Opacity" secondary:YES],slider]]];
    }
    if ([page isEqual:@"subtitles"])
        [list addArrangedSubview:[self menuButton:@"Caption style…" action:@"captionAppearance" selected:NO]];
    if ([page isEqual:@"mac-watch-next"]) {
        self.watchVisible = YES;
        NSString *choice = SLMenuText(menu[@"countdownAction"]);
        NSInteger seconds = [menu[@"countdown"] respondsToSelector:@selector(integerValue)] ? [menu[@"countdown"] integerValue] : 0;
        if (choice.length && seconds > 0) {
            NSTextField *label = [self menuText:[NSString stringWithFormat:@"Playing next in %ld s",(long)seconds] secondary:YES];
            [list addArrangedSubview:label];
            NSTimeInterval deadline = NSProcessInfo.processInfo.systemUptime + seconds;
            __weak typeof(self) weakSelf = self;
            self.watchCountdown = [NSTimer scheduledTimerWithTimeInterval:1 repeats:YES block:^(NSTimer *timer) {
                SLPlaybackChrome *view = weakSelf;
                if (!view) { [timer invalidate]; return; }
                NSInteger remaining = (NSInteger)ceil(deadline - NSProcessInfo.processInfo.systemUptime);
                if (remaining <= 0) {
                    [timer invalidate];
                    view.watchCountdown = nil;
                    if (view.action) view.action(@"select",choice);
                } else label.stringValue = [NSString stringWithFormat:@"Playing next in %ld s",(long)remaining];
            }];
        }
    }
    list.frame = NSMakeRect(0,0,324,MAX(1,ceil(list.fittingSize.height)));
    self.panel.documentView = list;
    [self.panelShell addSubview:self.panel];
    [self addSubview:self.panelShell];
    [self activeMenuButton].wantsLayer = YES;
    [self activeMenuButton].layer.cornerRadius = 7;
    [self activeMenuButton].layer.borderWidth = 1;
    [self activeMenuButton].layer.borderColor = [NSColor colorWithWhite:1 alpha:.26].CGColor;
    __weak typeof(self) weakSelf = self;
    self.menuMouseMonitor = [NSEvent addLocalMonitorForEventsMatchingMask:NSEventMaskLeftMouseDown|NSEventMaskRightMouseDown
        handler:^NSEvent *(NSEvent *event) {
        SLPlaybackChrome *view = weakSelf;
        if (!view.panel || event.window != view.window) return event;
        NSPoint point = [view convertPoint:event.locationInWindow fromView:nil];
        if (!NSPointInRect(point,view.panelShell.frame) && !NSPointInRect(point,view.tools.frame)) {
            [view dismissPanel];
            return nil;
        }
        return event;
    }];
    if (!self.watchVisible || !self.controlsHidden) [self revealControls];
    self.needsLayout = YES;
    [self layoutSubtreeIfNeeded];
    if (current) [current scrollRectToVisible:current.bounds];
    else [list scrollPoint:NSMakePoint(0,MAX(0,NSHeight(list.bounds)-NSHeight(self.panel.contentView.bounds)))];
}

- (void)clearMenu {
    [self.watchCountdown invalidate];
    self.watchCountdown = nil;
    self.watchVisible = NO;
    [self activeMenuButton].layer.borderWidth = 0;
    if (self.menuMouseMonitor) [NSEvent removeMonitor:self.menuMouseMonitor];
    self.menuMouseMonitor = nil;
    for (NSURLSessionDataTask *task in self.thumbnailTasks) [task cancel];
    self.thumbnailTasks = nil;
    [self.panelShell removeFromSuperview];
    self.panelShell = nil;
    self.panel = nil;
    self.menuAnchor = nil;
    self.menuPage = nil;
    self.appearanceMenu = NO;
    if (!self.updatingMenu) [self revealControls];
}

- (void)dismissPanel {
    BOOL nativePanel = self.appearanceMenu;
    [self clearMenu];
    if (!nativePanel && self.action) self.action(@"dismissMenu",nil);
}

- (void)setVLCAudioSyncAvailable:(BOOL)available offset:(NSInteger)milliseconds {
    if (self.vlcAudioSyncAvailable == available && self.vlcAudioOffset == milliseconds) return;
    self.vlcAudioSyncAvailable = available;
    self.vlcAudioOffset = milliseconds;
    if ([self.menuPage isEqual:@"mac-audio-sync"]) {
        if (available) [self showVLCAudioSync];
        else [self showPlaybackSettings];
    } else if ([self.menuPage isEqual:@"mac-settings"]) [self showPlaybackSettings];
}

- (void)showVLCAudioSync {
    if (!self.vlcAudioSyncAvailable) return;
    NSString *offset = self.vlcAudioOffset == 0 ? @"0 ms" :
        [NSString stringWithFormat:@"%ld ms %@",(long)labs(self.vlcAudioOffset),
            self.vlcAudioOffset < 0 ? @"earlier" : @"later"];
    [self showMenu:@{@"title":@"Audio Sync (VLC)",@"page":@"mac-audio-sync",@"rows":@[
        @{@"title":@"‹  Playback settings",@"id":@"mac:settingsBack"},
        @{@"title":offset,@"kind":@"section"},
        @{@"title":@"Audio earlier by 100 ms",@"id":@"mac:audioEarlier"},
        @{@"title":@"Audio later by 100 ms",@"id":@"mac:audioLater"},
        @{@"title":@"Use automatic sync",@"id":@"mac:audioSyncReset"}
    ]}];
    self.appearanceMenu = YES;
}

- (void)showPlaybackSettings {
    NSMutableArray *rows = [@[
        @{@"title":@"Auto Next",@"id":@"mac:toggleAutoNext",@"selected":@([self.metadata[@"autoNext"] boolValue])},
        @{@"title":@"Subtitle appearance",@"id":@"mac:captionAppearance"},
        @{@"title":@"Playback engine",@"detail":self.engine.stringValue ?: @"Unavailable",@"kind":@"section"}
    ] mutableCopy];
    if (self.vlcAudioSyncAvailable) [rows addObject:@{@"title":@"Audio Sync (VLC)",@"id":@"mac:audioSync"}];
    [rows addObject:@{@"title":@"Sources",@"id":@"mac:sources"}];
    [self showMenu:@{@"title":@"Playback settings",@"page":@"mac-settings",@"rows":rows}];
    self.appearanceMenu = YES;
}
- (void)showAppearance {
    NSArray *rows = @[
        @{@"title":@"‹  Playback settings", @"id":@"mac:settingsBack"},
        @{@"title":@"Size", @"kind":@"section"},
        @{@"title":@"Small", @"id":@"size:18"}, @{@"title":@"Medium", @"id":@"size:22"},
        @{@"title":@"Large", @"id":@"size:27"}, @{@"title":@"Extra Large", @"id":@"size:34"},
        @{@"title":@"Background", @"kind":@"section"},
        @{@"title":@"None", @"id":@"background:0"}, @{@"title":@"Subtle", @"id":@"background:0.62"},
        @{@"title":@"Solid", @"id":@"background:0.94"},
        @{@"title":@"Vertical position", @"kind":@"section"},
        @{@"title":@"Raise", @"id":@"position:1"}, @{@"title":@"Lower", @"id":@"position:-1"},
        @{@"title":@"Toggle text shadow", @"id":@"shadow:toggle"}
    ];
    NSUserDefaults *defaults = NSUserDefaults.standardUserDefaults;
    double size = [defaults doubleForKey:@"macCaptionSize"] ?: 22;
    NSNumber *opacity = [defaults objectForKey:@"macCaptionBackground"] ?: @.62;
    NSMutableArray *choices = [NSMutableArray arrayWithCapacity:rows.count];
    for (NSDictionary *row in rows) {
        NSString *identifier = row[@"id"];
        BOOL selected = ([identifier hasPrefix:@"size:"] && [[identifier substringFromIndex:5] doubleValue] == size) ||
            ([identifier hasPrefix:@"background:"] && [[identifier substringFromIndex:11] doubleValue] == opacity.doubleValue);
        if (selected) {
            NSMutableDictionary *marked = [row mutableCopy];
            marked[@"selected"] = @YES;
            [choices addObject:marked];
        } else [choices addObject:row];
    }
    [self showMenu:@{@"title":@"Subtitle appearance",@"page":@"mac-appearance",@"rows":choices}];
    self.appearanceMenu = YES;
}
- (void)changeAppearance:(NSString *)choice {
    NSArray *parts = [choice componentsSeparatedByString:@":"];
    if (parts.count != 2) return;
    NSUserDefaults *defaults = NSUserDefaults.standardUserDefaults;
    if ([parts[0] isEqual:@"size"]) [defaults setDouble:[parts[1] doubleValue] forKey:@"macCaptionSize"];
    if ([parts[0] isEqual:@"background"]) [defaults setDouble:[parts[1] doubleValue] forKey:@"macCaptionBackground"];
    if ([parts[0] isEqual:@"position"]) {
        double current = [defaults doubleForKey:@"macCaptionPosition"];
        [defaults setDouble:MAX(-2,MIN(6,current+[parts[1] doubleValue])) forKey:@"macCaptionPosition"];
    }
    if ([parts[0] isEqual:@"shadow"]) {
        NSNumber *setting = [defaults objectForKey:@"macCaptionShadow"];
        [defaults setBool:setting && !setting.boolValue forKey:@"macCaptionShadow"];
    }
    [self layoutCaption];
    [self showAppearance];
}
- (void)layoutCaption {
    NSString *text = self.caption.stringValue;
    self.captionPlate.hidden = !text.length || self.loading;
    if (self.captionPlate.hidden) return;
    NSUserDefaults *defaults = NSUserDefaults.standardUserDefaults;
    CGFloat size = [defaults doubleForKey:@"macCaptionSize"];
    CGFloat width = NSWidth(self.bounds), height = NSHeight(self.bounds);
    CGFloat configured = size > 0 ? size : ([self.captionModel[@"size"] doubleValue] ?: 22);
    self.caption.font = [NSFont systemFontOfSize:MAX(16,configured*MAX(.8,MIN(1.35,height/720))) weight:NSFontWeightMedium];
    NSNumber *background = [defaults objectForKey:@"macCaptionBackground"] ?: self.captionModel[@"opacity"] ?: @.62;
    self.captionPlate.layer.backgroundColor = [NSColor colorWithWhite:0 alpha:background.doubleValue].CGColor;
    NSNumber *shadowEnabled = [defaults objectForKey:@"macCaptionShadow"];
    if (!shadowEnabled || shadowEnabled.boolValue) {
        NSShadow *shadow = [NSShadow new];
        shadow.shadowColor = NSColor.blackColor;
        shadow.shadowBlurRadius = 3;
        shadow.shadowOffset = NSMakeSize(0,-1);
        self.caption.shadow = shadow;
    } else self.caption.shadow = nil;
    CGFloat available = MAX(30,width*.80-36);
    NSRect measured = [text boundingRectWithSize:NSMakeSize(available,CGFLOAT_MAX)
        options:NSStringDrawingUsesLineFragmentOrigin|NSStringDrawingUsesFontLeading
        attributes:@{NSFontAttributeName:self.caption.font}];
    CGFloat textWidth = MIN(available,ceil(NSWidth(measured))) + 16;
    CGFloat textHeight = MAX(ceil(NSHeight(measured))+8,
        ceil([self.caption.cell cellSizeForBounds:NSMakeRect(0,0,textWidth,CGFLOAT_MAX)].height));
    CGFloat position = [defaults doubleForKey:@"macCaptionPosition"]+[self.captionModel[@"position"] doubleValue];
    CGFloat bottom = (self.controlsHidden ? 45 : 127) + position*16;
    CGFloat y = MAX(52,MIN(height-110-textHeight,height-bottom-textHeight-10));
    self.captionPlate.frame = NSMakeRect((width-textWidth-20)/2,y,textWidth+20,textHeight+10);
    self.caption.frame = NSMakeRect(10,4,textWidth,textHeight);
}
- (void)invalidate {
    self.updatingMenu = YES;
    [self clearMenu];
    [self restorePlayerCursor];
    [NSNotificationCenter.defaultCenter removeObserver:self];
    if (self.pointerMonitor) [NSEvent removeMonitor:self.pointerMonitor];
    self.pointerMonitor = nil;
    if (self.keyboard) [NSEvent removeMonitor:self.keyboard];
    self.keyboard = nil;
    [self.artworkTask cancel];
    [self.hideTimer invalidate];
}
- (void)dealloc { [self invalidate]; }

- (double)creditsBoundaryForDuration:(double)duration {
    double outro = [self.metadata[@"outro"] doubleValue];
    NSArray *catalog = self.metadata[@"catalogOutro"];
    if (outro<=0 && catalog.count==2 && fabs([catalog[1] doubleValue]-duration)<=120)
        outro=[catalog[0] doubleValue];
    if (outro>0 && outro<duration-5) return outro;
    return 0;
}

- (NSArray *)introMarker {
    NSArray *intro = self.metadata[@"intro"];
    if (intro.count == 2) return intro;
    NSArray *catalog = self.metadata[@"catalogOutro"];
    if (catalog.count == 2 && fabs([catalog[1] doubleValue]-self.duration)>120) return nil;
    return self.metadata[@"catalogIntro"];
}

- (BOOL)needsFineClockAtTime:(double)time duration:(double)duration {
    if (self.cues.count || !self.skipButton.hidden) return YES;
    NSArray *intro=self.introSkipped?nil:[self introMarker];
    if (intro.count==2 && time>=[intro[0] doubleValue]-2 && time<[intro[1] doubleValue]) return YES;
    if (duration<=0) return YES;
    double credits=[self creditsBoundaryForDuration:duration];
    double next=duration-MIN(45,duration*.05);
    return duration-time<=2 || (credits>0 && fabs(credits-time)<=2) ||
        ([self.metadata[@"hasNext"] boolValue] && fabs(next-time)<=2);
}

- (void)showSkipTitle:(NSString *)title {
    if (![self.skipButton.title isEqualToString:title])
        self.skipButton.title = title;
    if (self.skipButton.hidden) self.skipButton.hidden=NO;
}

- (void)refreshSkip {
    if (!self.playing || self.loading || (self.panel && !self.watchVisible) || self.duration <= 0) {
        self.skipButton.hidden = YES;
        return;
    }
    NSArray *intro = [self introMarker];
    if (!self.introSkipped && intro.count==2 && self.time >= [intro[0] doubleValue] &&
        self.time < [intro[1] doubleValue] && [intro[1] doubleValue]<self.duration) {
        [self showSkipTitle:@"Skip intro"];
        return;
    }
    double outro = [self.metadata[@"outro"] doubleValue];
    NSArray *catalog = self.metadata[@"catalogOutro"];
    if (outro<=0 && catalog.count==2 && fabs([catalog[1] doubleValue]-self.duration)<=120) outro=[catalog[0] doubleValue];
    BOOL marked = outro>0 && outro<self.duration-5;
    double threshold = marked ? outro : self.duration-MIN(45,self.duration*.05);
    if ((marked || [self.metadata[@"hasNext"] boolValue]) && self.time>=threshold)
        [self showSkipTitle:marked?@"Skip credits":@"Next episode"];
    else if (!self.skipButton.hidden) self.skipButton.hidden=YES;
}

- (void)updateTime:(double)time duration:(double)duration confirmed:(BOOL)confirmed {
    if (confirmed && self.seeking) { self.seeking = NO; [self revealControls]; }
    self.duration = self.slider.duration = duration;
    self.endPosition.stringValue = SLPlaybackTimestamp(duration);
    if (self.seeking || self.slider.dragging) return;
    self.time = time;
    self.slider.fraction = duration > 0 ? time / duration : 0;
    self.position.stringValue = SLPlaybackTimestamp(time);
    [self refreshSkip];
    double credits = [self creditsBoundaryForDuration:duration];
    if (!self.creditsRequested && self.playing && !self.loading && !self.panel &&
        ![self.metadata[@"offline"] boolValue] && self.action && credits > 0 && time >= credits) {
        self.creditsRequested = YES;
        self.action(@"credits",@(time));
    }
    [self updateCaption];
}
- (void)setCaptionModel:(NSDictionary *)model {
    if ([model[@"cues"] isKindOfClass:NSArray.class]) {
        self.cues = model[@"cues"];
        double end = -1;
        NSMutableArray *ends = [NSMutableArray arrayWithCapacity:self.cues.count];
        for (NSArray *cue in self.cues) {
            end = MAX(end,[cue[1] doubleValue]);
            [ends addObject:@(end)];
        }
        self.cueEnds = ends;
    }
    _captionModel = model;
    self.caption.font = [NSFont systemFontOfSize:MAX(14,[model[@"size"] doubleValue]) weight:NSFontWeightMedium];
    self.caption.backgroundColor = [NSColor colorWithWhite:0 alpha:[model[@"opacity"] doubleValue]];
    [self updateCaption];
    [self setNeedsLayout:YES];
}

- (void)updateCaption {
    if (!self.cues.count && !self.caption.stringValue.length) return;
    double rate = [self.captionModel[@"rate"] doubleValue];
    double time = self.time - [self.captionModel[@"delay"] doubleValue] -
        rate*(self.time-[self.captionModel[@"anchor"] doubleValue]);
    NSUInteger low=0, high=self.cues.count;
    while (low<high) {
        NSUInteger mid=(low+high)/2;
        if ([self.cues[mid][0] doubleValue]<=time) low=mid+1;
        else high=mid;
    }
    NSString *text=@"";
    if (low && [self.cueEnds[low-1] doubleValue]>time) {
        if (low==1 || [self.cueEnds[low-2] doubleValue]<=time) text=self.cues[low-1][2];
        else {
            NSMutableArray *strings=[NSMutableArray array];
            for (NSUInteger i=low; i>0 && [self.cueEnds[i-1] doubleValue]>time; i--)
                if ([self.cues[i-1][1] doubleValue]>time) [strings insertObject:self.cues[i-1][2] atIndex:0];
            text=[strings componentsJoinedByString:@"\n"];
        }
    }
    if (![(self.caption.stringValue ?: @"") isEqual:text]) {
        self.caption.stringValue = text;
        self.caption.hidden = !text.length;
        [self setNeedsLayout:YES];
    }
}

@end
