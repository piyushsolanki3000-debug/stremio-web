#import "SLPlaybackChrome.h"
#import "SLMacTimeline.h"
#import <QuartzCore/QuartzCore.h>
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

@interface SLActionButton : NSButton
@property(nonatomic,copy) NSString *rowIdentifier;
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
- (void)mouseExited:(NSEvent *)event { self.layer.backgroundColor = nil; }
@end

@interface SLPlaybackChrome ()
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
@property NSTimer *hideTimer;
@property NSTrackingArea *movement;
@property double previousVolume;
@property NSScrollView *panel;
@property NSURLSessionDataTask *artworkTask;
@property id keyboard;
@property double time, duration;
@property(nonatomic) BOOL loading, introSkipped, playing, seeking, controlsHidden, appearanceMenu;
@end

@implementation SLPlaybackChrome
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
        [self button:@"Subtitle appearance" action:@"appearance"],[self button:@"Full Screen" action:@"fullscreen"],[self button:@"Close" action:@"close"]]];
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
    _skipButton = [self button:@"Skip intro" action:@"skip"];
    [self addSubview:_skipButton];
    _skipButton.hidden = YES;
    __weak typeof(self) weakSelf = self;
    _keyboard = [NSEvent addLocalMonitorForEventsMatchingMask:NSEventMaskKeyDown handler:^NSEvent *(NSEvent *event) {
        SLPlaybackChrome *view = weakSelf;
        if (!view.window.isKeyWindow || event.modifierFlags & (NSEventModifierFlagCommand|NSEventModifierFlagControl|NSEventModifierFlagOption)) return event;
        if ([view.window.firstResponder isKindOfClass:NSTextView.class]) return event;
        if (view.panel && event.keyCode != 53) return event;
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
    self.skipButton.frame = NSMakeRect(width-margin-140,height-145,140,27);
    [self layoutCaption];
    if (self.panel) {
        CGFloat panelHeight = MIN(NSHeight(self.panel.documentView.frame), MAX(1,height-160));
        self.panel.frame = NSMakeRect(MAX(10,width-395),60,MIN(380,width-20),panelHeight);
    }
}
- (void)configure:(NSDictionary *)metadata {
    self.metadata = metadata;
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
- (void)setControlsHidden:(BOOL)hidden {
    _controlsHidden = hidden;
    for (NSView *view in @[self.tools,self.titleLabel,self.engine,self.topFade]) view.hidden = hidden;
    for (NSView *view in @[self.slider,self.transport,self.position,self.endPosition,self.volume,self.bottomFade])
        view.hidden = hidden || self.loading;
    if (hidden) self.preview.hidden = YES;
    self.needsLayout = YES;
}
- (void)revealControls {
    if (self.controlsHidden) self.controlsHidden = NO;
    [self.hideTimer invalidate];
    self.hideTimer = nil;
    if (!self.playing || self.loading || self.panel || self.seeking || self.slider.dragging) return;
    __weak typeof(self) weakSelf = self;
    self.hideTimer = [NSTimer scheduledTimerWithTimeInterval:3 repeats:NO block:^(NSTimer *timer) {
        SLPlaybackChrome *view = weakSelf;
        if (!view || !view.playing || view.panel || view.seeking || view.slider.dragging) return;
        NSPoint pointer = [view convertPoint:view.window.mouseLocationOutsideOfEventStream fromView:nil];
        if (NSPointInRect(pointer,view.topFade.frame) || NSPointInRect(pointer,view.bottomFade.frame) ||
            (!view.skipButton.hidden && NSPointInRect(pointer,view.skipButton.frame))) return;
        view.controlsHidden = YES;
    }];
    self.hideTimer.tolerance = .2;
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
    if ([action isEqual:@"appearance"]) { [self showAppearance]; return; }
    if ([action isEqual:@"dismissMenu"]) { [self dismissPanel]; return; }
    if ([action isEqual:@"appearanceChoice"]) { [self changeAppearance:sender.rowIdentifier]; return; }
    if ([action isEqual:@"fullscreen"]) { [self.window toggleFullScreen:nil]; return; }
    if ([action isEqual:@"rewind"] || [action isEqual:@"forward"]) {
        [self requestSeek:self.time + ([action isEqual:@"rewind"] ? -10 : 10)]; return;
    }
    if ([action isEqual:@"skip"] && [sender.title isEqual:@"Skip intro"]) {
        self.introSkipped = YES; sender.hidden = YES;
        [self requestSeek:[[self introMarker].lastObject doubleValue]]; return;
    }
    if ([action isEqual:@"select"]) { if (self.action) self.action(action,sender.rowIdentifier); return; }
    if (self.action) self.action(action,[action isEqual:@"skip"] ? @(self.time) : nil);
}
- (void)showMenu:(NSDictionary *)menu {
    [self clearMenu];
    [self revealControls];
    self.panel = [NSScrollView new];
    self.panel.hasVerticalScroller = YES;
    self.panel.drawsBackground = YES;
    self.panel.backgroundColor = [NSColor colorWithWhite:.13 alpha:1];
    NSArray *rows = menu[@"rows"] ?: @[];
    NSStackView *list = [NSStackView new];
    list.orientation = NSUserInterfaceLayoutOrientationVertical;
    list.alignment = NSLayoutAttributeLeading;
    list.edgeInsets = NSEdgeInsetsMake(8,8,8,8);
    [list addArrangedSubview:[self button:@"Close menu" action:@"dismissMenu"]];
    if ([menu[@"back"] boolValue]) [list addArrangedSubview:[self button:@"Back" action:@"menuBack"]];
    if ([menu[@"seasonPicker"] boolValue]) [list addArrangedSubview:[self button:menu[@"title"] ?: @"Season" action:@"seasons"]];
    else {
        NSTextField *title = [self label:16];
        title.stringValue = menu[@"title"] ?: @"";
        [list addArrangedSubview:title];
    }
    for (NSDictionary *row in rows) {
        NSString *label = row[@"label"] ?: row[@"title"] ?: @"";
        NSString *detail = row[@"detail"] ?: row[@"subtitle"];
        if (detail.length) label = [label stringByAppendingFormat:@" · %@",detail];
        if ([row[@"kind"] isEqual:@"step"]) {
            NSTextField *value = [self label:13];
            value.stringValue = label;
            SLActionButton *minus = (SLActionButton *)[self button:@"−" action:@"select"];
            SLActionButton *plus = (SLActionButton *)[self button:@"+" action:@"select"];
            minus.rowIdentifier = row[@"decrease"];
            plus.rowIdentifier = row[@"increase"];
            minus.enabled = minus.rowIdentifier.length > 0;
            plus.enabled = plus.rowIdentifier.length > 0;
            [list addArrangedSubview:[NSStackView stackViewWithViews:@[minus,value,plus]]];
            continue;
        }
        if ([row[@"selected"] boolValue]) label = [@"✓  " stringByAppendingString:label];
        SLActionButton *button = (SLActionButton *)[self button:label action:@"select"];
        button.rowIdentifier = row[@"id"];
        if ([row[@"id"] containsString:@":"] && [menu[@"title"] isEqual:@"Subtitle appearance"]) button.identifier = @"appearanceChoice";
        button.enabled = [row[@"id"] length] != 0;
        NSString *art = row[@"artwork"];
        NSURL *url = art.length ? [NSURL URLWithString:art] : nil;
        if ([url.scheme.lowercaseString isEqual:@"https"] && !url.user && !url.password) {
            NSImageView *thumbnail = [[NSImageView alloc] initWithFrame:NSMakeRect(0,0,94,53)];
            thumbnail.imageScaling = NSImageScaleProportionallyUpOrDown;
            [thumbnail.widthAnchor constraintEqualToConstant:94].active = YES;
            [thumbnail.heightAnchor constraintEqualToConstant:53].active = YES;
            NSStackView *entry = [NSStackView stackViewWithViews:@[thumbnail,button]];
            entry.orientation = NSUserInterfaceLayoutOrientationHorizontal;
            [list addArrangedSubview:entry];
            __weak NSImageView *weakThumbnail = thumbnail;
            [[[NSURLSession sharedSession] dataTaskWithURL:url completionHandler:^(NSData *data, NSURLResponse *response, NSError *error) {
                if (error || data.length > 2*1024*1024) return;
                NSImage *image = [[NSImage alloc] initWithData:data];
                dispatch_async(dispatch_get_main_queue(), ^{ weakThumbnail.image = image; });
            }] resume];
        } else [list addArrangedSubview:button];
    }
    list.frame = NSMakeRect(0,0,365,MAX(1,ceil(list.fittingSize.height)));
    self.panel.documentView = list;
    [self addSubview:self.panel];
    [self setNeedsLayout:YES];
}
- (void)clearMenu { [self.panel removeFromSuperview]; self.panel = nil; self.appearanceMenu = NO; }
- (void)dismissPanel {
    BOOL nativePanel = self.appearanceMenu;
    [self clearMenu];
    if (!nativePanel && self.action) self.action(@"dismissMenu",nil);
    [self revealControls];
}
- (void)showAppearance {
    NSArray *rows = @[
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
    [self showMenu:@{@"title":@"Subtitle appearance",@"rows":rows}];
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
    return ![self.metadata[@"series"] boolValue] && duration>=1200 ?
        duration-MIN(duration*.05,300) : 0;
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
    if (self.loading || self.panel != nil || self.duration <= 0) {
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
    if ([self.metadata[@"hasNext"] boolValue] && self.time>=threshold)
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
