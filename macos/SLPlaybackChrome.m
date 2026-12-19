#import "SLPlaybackChrome.h"
#import <QuartzCore/QuartzCore.h>
#include "SLMacPlaybackIcons.inc"

@interface SLActionButton : NSButton
@property(nonatomic,copy) NSString *rowIdentifier;
@end
@implementation SLActionButton
@end

@interface SLPlaybackChrome ()
@property(nonatomic,copy) NSDictionary *metadata, *captionModel;
@property NSArray *cues, *cueEnds;
@property NSImageView *artwork;
@property NSTextField *titleLabel, *engine, *position, *caption;
@property NSButton *playButton, *skipButton, *saver;
@property NSStackView *tools, *transport;
@property NSSlider *slider, *volume;
@property NSScrollView *panel;
@property NSURLSessionDataTask *artworkTask;
@property id keyboard;
@property double time, duration;
@property(nonatomic) BOOL loading, introSkipped;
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
        @"previous":@"previous", @"rewind":@"rewind", @"forward":@"forward", @"next":@"next"}[action];
    if (icon) {
        button.image = SLPlayerIcon(icon,22);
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
    _artwork.imageScaling = NSImageScaleProportionallyUpOrDown;
    [self addSubview:_artwork];
    _titleLabel = [self label:16];
    _engine = [self label:11];
    _position = [self label:12];
    _caption = [NSTextField wrappingLabelWithString:@""];
    _caption.textColor = NSColor.whiteColor;
    _caption.alignment = NSTextAlignmentCenter;
    _caption.maximumNumberOfLines = 4;
    _caption.drawsBackground = YES;
    _caption.backgroundColor = [NSColor colorWithWhite:0 alpha:0.7];
    for (NSView *element in @[_titleLabel,_engine,_position,_caption]) [self addSubview:element];
    _saver = [self button:@"Battery Saver" action:@"batterySaver"];
    _tools = [self row:@[_saver,[self button:@"Subtitles" action:@"subtitles"],[self button:@"Audio" action:@"audio"],
        [self button:@"Episodes" action:@"episodes"],[self button:@"Sources" action:@"sources"],
        [self button:@"Full Screen" action:@"fullscreen"],[self button:@"Close" action:@"close"]]];
    _playButton = [self button:@"Play" action:@"togglePlayback"];
    _transport = [self row:@[[self button:@"Previous" action:@"previous"],[self button:@"−10 s" action:@"rewind"],
        _playButton,[self button:@"+10 s" action:@"forward"],[self button:@"Next" action:@"next"]]];
    _slider = [NSSlider sliderWithValue:0 minValue:0 maxValue:1 target:self action:@selector(slid:)];
    _slider.continuous = NO;
    [self addSubview:_slider];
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
        switch (event.keyCode) {
            case 49: if (view.action) view.action(@"togglePlayback", nil); return nil;
            case 123: [view requestSeek:view.time-10]; return nil;
            case 124: [view requestSeek:view.time+10]; return nil;
            case 53: if (view.panel) { [view clearMenu]; if (view.action) view.action(@"dismissMenu",nil); return nil; } break;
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
    self.tools.frame = NSMakeRect(MAX(8,width-390),10,MIN(380,width-16),34);
    self.titleLabel.frame = NSMakeRect(14,12,MAX(90,width-405),22);
    self.engine.frame = NSMakeRect(14,36,MAX(90,width-405),17);
    self.transport.frame = NSMakeRect(MAX(8,(width-350)/2),height-57,350,30);
    self.position.frame = NSMakeRect(14,height-30,175,22);
    self.slider.frame = NSMakeRect(190,height-31,MAX(1,width-207),22);
    self.volume.frame = NSMakeRect(MAX(8,width-128),height-57,110,22);
    self.skipButton.frame = NSMakeRect(width-150,height-114,135,25);
    CGFloat captionPosition = [self.captionModel[@"position"] doubleValue];
    self.caption.frame = NSMakeRect(width*.15,height-178-captionPosition*18,width*.70,65);
    self.panel.frame = NSMakeRect(MAX(10,width-395),65,MIN(380,width-20),MAX(1,height-140));
}
- (void)configure:(NSDictionary *)metadata {
    self.metadata = metadata;
    self.titleLabel.stringValue = metadata[@"title"] ?: @"";
    [self updateBatterySaver:[metadata[@"batterySaver"] boolValue] announce:NO];
    self.tools.arrangedSubviews[3].hidden = ![metadata[@"series"] boolValue];
    self.tools.arrangedSubviews[4].hidden = [metadata[@"offline"] boolValue];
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
- (void)setLoading:(BOOL)loading {
    _loading = loading;
    self.artwork.hidden = !loading;
    self.slider.hidden = self.transport.hidden = self.position.hidden = self.volume.hidden = loading;
    if (!loading) [self.artworkTask cancel];
}
- (void)showPlaybackFailure { [self setLoading:NO]; self.engine.stringValue = @"Playback failed"; }
- (void)setPlaying:(BOOL)playing { self.playButton.image = SLPlayerIcon(playing ? @"pause" : @"play",22);
    [self.playButton setAccessibilityLabel:playing ? @"Pause" : @"Play"]; }
- (void)requestSeek:(double)time {
    if (self.duration > 0 && self.action) self.action(@"seek",@(MAX(0,MIN(self.duration,time))));
}
- (void)volumeChanged:(NSSlider *)sender { if (self.action) self.action(@"volume",@(sender.doubleValue)); }
- (void)slid:(NSSlider *)slider { [self requestSeek:slider.doubleValue * self.duration]; }
- (void)mouseDown:(NSEvent *)event {
    if (event.clickCount == 2) {
        NSPoint point = [self convertPoint:event.locationInWindow fromView:nil];
        [self requestSeek:self.time + (point.x < self.bounds.size.width / 2 ? -10 : 10)];
    }
}
- (void)pressed:(SLActionButton *)sender {
    NSString *action = sender.identifier;
    if ([action isEqual:@"fullscreen"]) { [self.window toggleFullScreen:nil]; return; }
    if ([action isEqual:@"rewind"] || [action isEqual:@"forward"]) {
        [self requestSeek:self.time + ([action isEqual:@"rewind"] ? -10 : 10)]; return;
    }
    if ([action isEqual:@"skip"] && [sender.title isEqual:@"Skip intro"]) {
        self.introSkipped = YES; sender.hidden = YES;
        [self requestSeek:[[self introMarker].lastObject doubleValue]]; return;
    }
    if ([action isEqual:@"select"]) { if (self.action) self.action(action,sender.rowIdentifier); return; }
    if ([action isEqual:@"dismissMenu"]) [self clearMenu];
    if (self.action) self.action(action,[action isEqual:@"skip"] ? @(self.time) : nil);
}
- (void)showMenu:(NSDictionary *)menu {
    [self clearMenu];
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
        SLActionButton *button = (SLActionButton *)[self button:label action:@"select"];
        button.rowIdentifier = row[@"id"];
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
    list.frame = NSMakeRect(0,0,365,MAX(120,list.fittingSize.height));
    self.panel.documentView = list;
    [self addSubview:self.panel];
    [self setNeedsLayout:YES];
}
- (void)clearMenu { [self.panel removeFromSuperview]; self.panel = nil; }
- (void)invalidate {
    if (self.keyboard) [NSEvent removeMonitor:self.keyboard];
    self.keyboard = nil;
    [self.artworkTask cancel];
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
    self.time = time; self.duration = duration;
    self.slider.doubleValue = duration > 0 ? time / duration : 0;
    self.position.stringValue = [NSString stringWithFormat:@"%ld:%02ld / %ld:%02ld",
        (long)time/60,(long)time%60,(long)duration/60,(long)duration%60];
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
