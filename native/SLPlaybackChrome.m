#import "SLPlaybackChrome.h"
#import <MediaPlayer/MediaPlayer.h>
#import <ImageIO/ImageIO.h>
#import <math.h>

#include "SLPlaybackIcons.inc"
#include "SLPlaybackMenuCell.inc"

static NSString *Timestamp(double time) {
    NSInteger seconds = (NSInteger)MAX(0, time);
    if (seconds >= 3600)
        return [NSString stringWithFormat:@"%ld:%02ld:%02ld", (long)(seconds/3600), (long)(seconds/60%60), (long)(seconds%60)];
    return [NSString stringWithFormat:@"%ld:%02ld", (long)(seconds / 60), (long)(seconds % 60)];
}

static UIImage *Downsample(NSData *data, NSUInteger size) {
    if (!data.length) return nil;
    CGImageSourceRef source = CGImageSourceCreateWithData((__bridge CFDataRef)data, NULL);
    if (!source) return nil;
    NSDictionary *options=@{(__bridge NSString *)kCGImageSourceCreateThumbnailFromImageAlways:@YES,
        (__bridge NSString *)kCGImageSourceCreateThumbnailWithTransform:@YES,
        (__bridge NSString *)kCGImageSourceThumbnailMaxPixelSize:@(size)};
    CGImageRef thumbnail = CGImageSourceCreateThumbnailAtIndex(source,0,(__bridge CFDictionaryRef)options);
    CFRelease(source);
    if (!thumbnail) return nil;
    UIImage *image = [UIImage imageWithCGImage:thumbnail];
    CGImageRelease(thumbnail);
    return image;
}

@interface SLPlaybackControls : UIView
@end

@implementation SLPlaybackControls
- (UIView *)hitTest:(CGPoint)point withEvent:(UIEvent *)event {
    UIView *target = [super hitTest:point withEvent:event];
    return target == self ? nil : target;
}
@end

@interface SLPlaybackSlider : UISlider
@end

@implementation SLPlaybackSlider
- (CGRect)trackRectForBounds:(CGRect)bounds {
    // The 56-point gesture surface is independent of the visible 7-point track.
    return CGRectMake(0, floor((CGRectGetHeight(bounds)-7)/2), CGRectGetWidth(bounds), 7);
}
@end

static UIImage *SLSeekThumb(void) {
    UIGraphicsBeginImageContextWithOptions(CGSizeMake(16,16),NO,0);
    [UIColor.whiteColor setFill];
    [[UIBezierPath bezierPathWithOvalInRect:CGRectMake(0,0,16,16)] fill];
    UIImage *thumb = UIGraphicsGetImageFromCurrentImageContext();
    UIGraphicsEndImageContext();
    return thumb;
}

@interface SLPlaybackChrome ()
@property(nonatomic,strong) UIView *canvas;
@property(nonatomic,strong) UIView *gestureSurface;
@property(nonatomic,strong) UIView *controls;
@property(nonatomic,strong) UIImageView *artwork;
@property(nonatomic,strong) NSURLSessionDataTask *artworkTask;
@property(nonatomic,strong) UILabel *titleLabel;
@property(nonatomic,strong) UILabel *engineLabel;
@property(nonatomic,strong) UILabel *saverToast;
@property(nonatomic,strong) UIButton *saverButton;
@property NSUInteger saverToastGeneration;
@property(nonatomic,strong) UILabel *status;
@property(nonatomic,strong) UILabel *clock;
@property(nonatomic,strong) UILabel *durationClock;
@property(nonatomic,strong) UIView *loadingTools;
@property(nonatomic,strong) UIButton *loadingClose;
@property(nonatomic,strong) UIButton *loadingSources;
@property(nonatomic,strong) UIButton *panelClose;
@property(nonatomic,strong) UIButton *panelBack;
@property(nonatomic,strong) UIButton *seasonButton;
@property(nonatomic,strong) UILabel *caption;
@property(nonatomic,strong) UIButton *pauseButton;
@property(nonatomic,strong) UIButton *skipButton;
@property(nonatomic,strong) UISlider *slider;
@property(nonatomic,strong) UIStackView *tools;
@property(nonatomic,strong) UIStackView *transport;
@property(nonatomic,strong) UIView *panel;
@property(nonatomic,strong) UILabel *panelTitle;
@property(nonatomic,strong) UITableView *table;
@property(nonatomic,strong) NSCache<NSString *, UIImage *> *thumbnails;
@property(nonatomic,strong) NSMutableDictionary<NSString *, NSURLSessionDataTask *> *thumbnailTasks;
@property NSUInteger menuGeneration;
@property(nonatomic,copy) NSString *menuPage;
@property(nonatomic,strong) NSMutableSet<NSString *> *unavailableThumbnails;
@property(nonatomic,copy) NSArray *rows;
@property(nonatomic,copy) NSDictionary *metadata;
@property(nonatomic,copy) NSArray *cues;
@property(nonatomic,copy) NSArray *cueEnds;
@property(nonatomic,copy) NSDictionary *captionModel;
@property(nonatomic,copy) NSString *embeddedCaption;
@property(nonatomic,strong) NSTimer *hideTimer;
@property(nonatomic,strong) MPVolumeView *volumeView;
@property(nonatomic,weak) UISlider *volumeSlider;
@property(nonatomic,copy) NSString *artworkURL;
@property(nonatomic,copy) NSArray<NSString *> *artworkCandidates;
@property double time;
@property double duration;
@property double gestureValue;
@property BOOL gestureVolume;
@property BOOL scrubbing;
@property BOOL seeking;
@property BOOL playing;
@property BOOL loading;
@property BOOL introSkipped;
@end

@implementation SLPlaybackChrome

- (UIButton *)button:(NSString *)title action:(NSString *)action {
    UIButton *button = [UIButton buttonWithType:UIButtonTypeSystem];
    button.tintColor = UIColor.whiteColor;
    button.titleLabel.font = [UIFont systemFontOfSize:17 weight:UIFontWeightSemibold];
    button.accessibilityIdentifier = action;
    [button setTitle:title forState:UIControlStateNormal];
    [button addTarget:self action:@selector(pressed:) forControlEvents:UIControlEventTouchUpInside];
    NSLayoutConstraint *width = [button.widthAnchor constraintGreaterThanOrEqualToConstant:46];
    width.priority = UILayoutPriorityDefaultHigh;
    width.active = YES;
    return button;
}

- (UIButton *)iconButton:(NSString *)icon action:(NSString *)action label:(NSString *)label size:(CGFloat)size {
    UIButton *button = [self button:nil action:action];
    [button setImage:SLPlayerIcon(icon,size) forState:UIControlStateNormal];
    button.accessibilityLabel = label;
    return button;
}

- (UILabel *)label:(CGFloat)size {
    UILabel *label = [UILabel new];
    label.textColor = UIColor.whiteColor;
    label.font = [UIFont systemFontOfSize:size weight:UIFontWeightMedium];
    return label;
}

- (UIStackView *)stack:(NSArray<UIView *> *)views {
    UIStackView *stack = [[UIStackView alloc] initWithArrangedSubviews:views];
    stack.spacing = 6;
    return stack;
}

- (instancetype)initWithFrame:(CGRect)frame {
    if (!(self = [super initWithFrame:frame])) return nil;
    self.canvas = [UIView new];
    [self addSubview:self.canvas];
    self.artwork = [UIImageView new];
    self.artwork.contentMode = UIViewContentModeScaleAspectFit;
    self.artwork.clipsToBounds = YES;
    [self.canvas addSubview:self.artwork];
    self.gestureSurface = [UIView new];
    [self.canvas addSubview:self.gestureSurface];
    UITapGestureRecognizer *tap = [[UITapGestureRecognizer alloc] initWithTarget:self action:@selector(toggleControls:)];
    UITapGestureRecognizer *doubleTap = [[UITapGestureRecognizer alloc] initWithTarget:self action:@selector(doubleTap:)];
    doubleTap.numberOfTapsRequired = 2;
    [tap requireGestureRecognizerToFail:doubleTap];
    [self.gestureSurface addGestureRecognizer:tap];
    [self.gestureSurface addGestureRecognizer:doubleTap];
    UIPanGestureRecognizer *pan = [[UIPanGestureRecognizer alloc] initWithTarget:self action:@selector(adjust:)];
    pan.delegate = self;
    [self.gestureSurface addGestureRecognizer:pan];
    self.volumeView = [[MPVolumeView alloc] initWithFrame:CGRectMake(-200,-200,100,30)];
    self.volumeView.showsRouteButton = NO;
    [self.canvas addSubview:self.volumeView];
    for (UIView *view in self.volumeView.subviews)
        if ([view isKindOfClass:UISlider.class]) { self.volumeSlider = (UISlider *)view; break; }
    self.caption = [self label:22];
    self.caption.textAlignment = NSTextAlignmentCenter;
    self.caption.numberOfLines = 0;
    self.caption.hidden = YES;
    [self.canvas addSubview:self.caption];
    self.controls = [SLPlaybackControls new];
    [self.canvas addSubview:self.controls];
    self.titleLabel = [self label:15];
    [self.controls addSubview:self.titleLabel];
    self.engineLabel=[self label:12];
    self.engineLabel.textColor=[UIColor colorWithWhite:.75 alpha:1];
    [self.controls addSubview:self.engineLabel];
    self.saverToast=[self label:13];
    self.saverToast.textAlignment=NSTextAlignmentCenter;
    self.saverToast.backgroundColor=[UIColor colorWithWhite:0 alpha:.8];
    self.saverToast.layer.cornerRadius=7;
    self.saverToast.clipsToBounds=YES;
    self.saverToast.hidden=YES;
    [self.controls addSubview:self.saverToast];
    self.saverButton=[self iconButton:@"battery" action:@"batterySaver" label:@"Battery Saver" size:22];
    self.tools = [self stack:@[
        self.saverButton,
        [self iconButton:@"subtitles" action:@"subtitles" label:@"Subtitles" size:22],
        [self iconButton:@"audio" action:@"audio" label:@"Audio tracks" size:22],
        [self iconButton:@"episodes" action:@"episodes" label:@"Episodes" size:22],
        [self iconButton:@"sources" action:@"sources" label:@"Sources" size:22],
        [self iconButton:@"close" action:@"close" label:@"Close player" size:24]
    ]];
    self.tools.spacing = 0;
    self.tools.distribution = UIStackViewDistributionFillEqually;
    [self.controls addSubview:self.tools];
    self.pauseButton = [self iconButton:@"play" action:@"togglePlayback" label:@"Play" size:28];
    self.transport = [self stack:@[
        [self iconButton:@"previous" action:@"previous" label:@"Restart or previous episode" size:24],
        [self iconButton:@"rewind" action:@"rewind" label:@"Back 10 seconds" size:28],
        self.pauseButton,
        [self iconButton:@"forward" action:@"forward" label:@"Forward 10 seconds" size:28],
        [self iconButton:@"next" action:@"next" label:@"Next episode" size:24]
    ]];
    self.transport.spacing = 0;
    self.transport.distribution = UIStackViewDistributionFillEqually;
    [self.controls addSubview:self.transport];
    self.slider = [SLPlaybackSlider new];
    UIImage *thumb = SLSeekThumb();
    [self.slider setThumbImage:thumb forState:UIControlStateNormal];
    [self.slider setThumbImage:thumb forState:UIControlStateHighlighted];
    self.slider.minimumTrackTintColor = UIColor.whiteColor;
    self.slider.maximumTrackTintColor = [UIColor colorWithWhite:1 alpha:.32];
    self.slider.accessibilityLabel = @"Playback position";
    self.slider.accessibilityTraits |= UIAccessibilityTraitAdjustable;
    [self.slider addTarget:self action:@selector(accessibleSeek:) forControlEvents:UIControlEventValueChanged];
    UIView *seekTarget = [UIView new];
    seekTarget.accessibilityElements = @[self.slider];
    self.slider.userInteractionEnabled = YES;
    [seekTarget addSubview:self.slider];
    UIView *seekTouch = [UIView new];
    seekTouch.autoresizingMask = UIViewAutoresizingFlexibleWidth | UIViewAutoresizingFlexibleHeight;
    seekTouch.isAccessibilityElement = NO;
    [seekTarget addSubview:seekTouch];
    UIPanGestureRecognizer *seek = [[UIPanGestureRecognizer alloc] initWithTarget:self action:@selector(seekGesture:)];
    [seekTouch addGestureRecognizer:seek];
    UITapGestureRecognizer *seekTap = [[UITapGestureRecognizer alloc] initWithTarget:self action:@selector(seekGesture:)];
    [seekTouch addGestureRecognizer:seekTap];
    [self.controls addSubview:seekTarget];
    self.clock = [self label:13];
    self.durationClock = [self label:13];
    self.durationClock.textAlignment = NSTextAlignmentRight;
    for (UILabel *clock in @[self.clock,self.durationClock]) {
        clock.font = [UIFont monospacedDigitSystemFontOfSize:13 weight:UIFontWeightMedium];
        [self.controls addSubview:clock];
    }
    self.loadingClose = [self iconButton:@"close" action:@"close" label:@"Cancel loading" size:24];
    self.loadingSources = [self iconButton:@"sources" action:@"sources" label:@"Choose source" size:22];
    self.loadingTools = [UIView new];
    for (UIButton *button in @[self.loadingSources,self.loadingClose]) {
        button.backgroundColor = [UIColor colorWithWhite:0 alpha:.72];
        button.layer.cornerRadius = 22;
        [self.loadingTools addSubview:button];
    }
    [self.canvas addSubview:self.loadingTools];
    self.status = [self label:15];
    self.status.textAlignment = NSTextAlignmentCenter;
    [self.canvas addSubview:self.status];
    self.skipButton = [self button:@"" action:@"skip"];
    self.skipButton.backgroundColor = [UIColor colorWithWhite:.10 alpha:.94];
    self.skipButton.layer.cornerRadius = 8;
    self.skipButton.hidden = YES;
    [self.canvas addSubview:self.skipButton];
    self.panel = [UIView new];
    self.panel.backgroundColor = [UIColor colorWithWhite:.07 alpha:1];
    self.panel.hidden = YES;
    self.panel.accessibilityViewIsModal = YES;
    [self.canvas addSubview:self.panel];
    self.panelTitle = [self label:18];
    self.panelTitle.accessibilityTraits = UIAccessibilityTraitHeader;
    [self.panel addSubview:self.panelTitle];
    self.panelClose = [self iconButton:@"close" action:@"dismissMenu" label:@"Close panel" size:22];
    self.panelBack = [self iconButton:@"back" action:@"menuBack" label:@"Back" size:22];
    [self.panel addSubview:self.panelClose];
    [self.panel addSubview:self.panelBack];
    self.seasonButton = [self button:nil action:@"seasons"];
    self.seasonButton.hidden = YES;
    self.seasonButton.contentHorizontalAlignment = UIControlContentHorizontalAlignmentLeft;
    self.seasonButton.titleLabel.font = [UIFont systemFontOfSize:18 weight:UIFontWeightSemibold];
    [self.panel addSubview:self.seasonButton];
    self.table = [[UITableView alloc] initWithFrame:CGRectZero style:UITableViewStylePlain];
    self.table.backgroundColor = UIColor.clearColor;
    self.table.separatorStyle = UITableViewCellSeparatorStyleNone;
    self.table.rowHeight = UITableViewAutomaticDimension;
    self.table.estimatedRowHeight = 44;
    self.table.contentInset = UIEdgeInsetsMake(4,0,12,0);
    self.table.contentInsetAdjustmentBehavior = UIScrollViewContentInsetAdjustmentNever;
    self.table.keyboardDismissMode = UIScrollViewKeyboardDismissModeOnDrag;
    [self.table registerClass:SLPlaybackMenuCell.class forCellReuseIdentifier:@"playback-row"];
    self.thumbnails = [NSCache new];
    self.thumbnails.countLimit = 48;
    self.thumbnailTasks = [NSMutableDictionary dictionary];
    self.unavailableThumbnails = [NSMutableSet set];
    self.table.dataSource = self;
    self.table.delegate = self;
    [self.panel addSubview:self.table];
    [self setLoading:YES];
    return self;
}

- (void)layoutSubviews {
    [super layoutSubviews];
    CGSize size = self.bounds.size;
    BOOL rotate = size.width < size.height;
    self.canvas.transform = CGAffineTransformIdentity;
    self.canvas.bounds = CGRectMake(0,0,rotate ? size.height : size.width, rotate ? size.width : size.height);
    self.canvas.center = CGPointMake(size.width/2, size.height/2);
    self.canvas.transform = rotate ? CGAffineTransformMakeRotation(M_PI_2) : CGAffineTransformIdentity;
    CGFloat w = CGRectGetWidth(self.canvas.bounds), h = CGRectGetHeight(self.canvas.bounds);
    self.artwork.frame = self.gestureSurface.frame = self.controls.frame = self.canvas.bounds;
    CGFloat panelWidth = MIN(380, w*.49);
    self.panel.frame = CGRectMake(w-panelWidth,0,panelWidth,h);
    CGFloat headingX = self.panelBack.hidden ? 15 : 48;
    self.panelTitle.frame = CGRectMake(headingX,4,panelWidth-headingX-50,44);
    self.seasonButton.frame = self.panelTitle.frame;
    self.panelClose.frame = CGRectMake(panelWidth-49,4,44,44);
    self.panelBack.frame = CGRectMake(2,4,44,44);
    self.table.frame = CGRectMake(0,52,panelWidth,h-52);
    self.tools.frame=CGRectMake(MAX(w-298,0),4,288,44);
    self.titleLabel.frame=CGRectMake(20,6,MAX(w-330,60),23);
    self.engineLabel.frame=CGRectMake(20,29,MAX(w-330,60),18);
    self.saverToast.frame=CGRectMake((w-210)/2,60,210,32);
    CGFloat transportWidth = MIN(340,w*.68);
    self.transport.frame = CGRectMake((w-transportWidth)/2,h-58,transportWidth,50);
    UIView *seekTarget = self.slider.superview;
    seekTarget.frame = CGRectMake(20,h-137,w-40,56);
    self.slider.frame = seekTarget.bounds;
    seekTarget.subviews.lastObject.frame = seekTarget.bounds;
    self.clock.frame = CGRectMake(20,h-91,100,23);
    self.durationClock.frame = CGRectMake(w-120,h-91,100,23);
    self.loadingTools.frame = CGRectMake(w-112,10,96,44);
    self.loadingClose.frame = CGRectMake(52,0,44,44);
    self.loadingSources.frame = CGRectMake(0,0,44,44);
    self.skipButton.frame = CGRectMake(w-164,h*.67,144,44);
    self.status.frame = CGRectMake(20,h-51,w-40,30);
    CGFloat position = [self.captionModel[@"position"] doubleValue];
    CGFloat maxWidth = w*.84;
    CGSize captionSize = [self.caption sizeThatFits:CGSizeMake(maxWidth,h*.4)];
    CGFloat width = MIN(maxWidth,captionSize.width+20), height = captionSize.height+8;
    self.caption.frame = CGRectMake((w-width)/2,h-125-height-position*18,width,height);
}

- (void)updateBatterySaver:(BOOL)enabled announce:(BOOL)announce {
    [self.saverButton setImage:SLPlayerIcon(enabled?@"batteryOn":@"battery",22) forState:UIControlStateNormal];
    self.saverButton.accessibilityValue=enabled?@"On":@"Off";
    if (!announce) return;
    [self reveal];
    self.saverToast.text=enabled?@"Battery Saver enabled":@"Battery Saver disabled";
    self.saverToast.hidden=NO;
    NSUInteger generation=++self.saverToastGeneration;
    __weak SLPlaybackChrome *weakSelf=self;
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(1.4*NSEC_PER_SEC)),dispatch_get_main_queue(),^{
        SLPlaybackChrome *view=weakSelf;
        if(view.saverToastGeneration==generation)view.saverToast.hidden=YES;
    });
}

- (void)setEngineIndicator:(NSString *)engine { self.engineLabel.text=engine; }

- (void)configure:(NSDictionary *)metadata {
    self.metadata = metadata;
    self.titleLabel.text = metadata[@"title"];
    [self updateBatterySaver:[metadata[@"batterySaver"] boolValue] announce:NO];
    self.tools.arrangedSubviews[3].hidden = ![metadata[@"series"] boolValue];
    self.loadingSources.hidden = self.tools.arrangedSubviews[4].hidden = [metadata[@"offline"] boolValue];
    self.transport.arrangedSubviews.lastObject.hidden = ![metadata[@"hasNext"] boolValue];
    if (!self.loading) return;
    NSArray *candidates = metadata[@"artworkCandidates"];
    if (!candidates.count && [metadata[@"artwork"] length]) candidates = @[metadata[@"artwork"]];
    if (!candidates.count || [self.artworkCandidates isEqual:candidates]) return;
    // The source can have fewer metadata fields than the preflight screen.
    // Keep its already requested image when it still appears in the candidate list.
    BOOL reuse = [candidates containsObject:self.artworkURL ?: @""];
    self.artworkCandidates = candidates;
    if (!reuse) {
        [self.artworkTask cancel];
        self.artworkTask = nil;
        self.artworkURL = nil;
        [self loadArtworkAtIndex:0];
    }
}

- (void)loadArtworkAtIndex:(NSUInteger)index {
    if (!self.loading || index >= self.artworkCandidates.count) return;
    NSString *url = self.artworkCandidates[index];
    self.artworkURL = url;
    if ([url hasPrefix:@"data:image/jpeg;base64,"] && url.length < 2400000) {
        NSData *data = [[NSData alloc] initWithBase64EncodedString:[url substringFromIndex:23] options:0];
        self.artwork.image = Downsample(data,1280);
        if (!self.artwork.image) [self loadArtworkAtIndex:index+1];
        return;
    }
    NSURL *remote = [NSURL URLWithString:url];
    if (![remote.scheme.lowercaseString isEqual:@"https"] || !remote.host.length || remote.user || remote.password) {
        [self loadArtworkAtIndex:index+1];
        return;
    }
    __weak typeof(self) weakSelf = self;
    self.artworkTask = [NSURLSession.sharedSession dataTaskWithURL:remote completionHandler:^(NSData *data, NSURLResponse *response, NSError *error) {
        UIImage *image = data.length <= 8*1024*1024 ? Downsample(data,1280) : nil;
        dispatch_async(dispatch_get_main_queue(), ^{
            SLPlaybackChrome *view = weakSelf;
            if (!view.loading || ![view.artworkURL isEqual:url]) return;
            view.artworkTask = nil;
            if (image) view.artwork.image = image;
            else {
                NSUInteger attempted = [view.artworkCandidates indexOfObject:url];
                if (attempted != NSNotFound) [view loadArtworkAtIndex:attempted+1];
            }
        });
    }];
    [self.artworkTask resume];
}

- (void)setLoading:(BOOL)loading {
    _loading = loading;
    self.slider.enabled = !loading;
    self.controls.hidden = loading;
    self.loadingTools.hidden = !loading || !self.panel.hidden;
    self.artwork.hidden = !loading;
    self.status.hidden = YES;
    self.status.text = nil;
    if (!loading) {
        [self.artworkTask cancel];
        self.artworkTask = nil;
        self.artwork.image = nil;
    }
}

- (void)showPlaybackFailure:(NSString *)message {
    [self setLoading:YES];
    self.status.hidden = NO;
    self.status.text = message.length ? message : @"Playback failed · Choose another source";
}

- (double)creditsBoundaryForDuration:(double)duration {
    double outro = [self.metadata[@"outro"] doubleValue];
    NSArray *catalog = self.metadata[@"catalogOutro"];
    if (outro<=0 && catalog.count==2 && fabs([catalog[1] doubleValue]-duration)<=120)
        outro=[catalog[0] doubleValue];
    if (outro>0 && outro<duration-5) return outro;
    return ![self.metadata[@"series"] boolValue] && duration>=1200 ?
        duration-MIN(duration*.05,300) : 0;
}

- (void)reveal {
    self.controls.hidden = self.loading || !self.panel.hidden;
    self.loadingTools.hidden = !self.loading || !self.panel.hidden;
    [self.hideTimer invalidate];
    if (self.loading) return;
    if (!self.scrubbing && !self.controls.hidden) [self displayPosition:self.time];
    if (!self.playing || !self.panel.hidden || self.scrubbing || UIAccessibilityIsVoiceOverRunning()) return;
    __weak typeof(self) weakSelf = self;
    self.hideTimer = [NSTimer scheduledTimerWithTimeInterval:4 repeats:NO block:^(NSTimer *timer) {
        weakSelf.controls.hidden = YES;
    }];
}

- (void)setPlaying:(BOOL)playing {
    if (_playing == playing) return;
    _playing = playing;
    [self.pauseButton setImage:SLPlayerIcon(playing ? @"pause" : @"play",28) forState:UIControlStateNormal];
    self.pauseButton.accessibilityLabel = playing ? @"Pause" : @"Play";
    [self reveal];
}

- (void)toggleControls:(UITapGestureRecognizer *)tap {
    if (!self.panel.hidden) { [self pressed:nil]; return; }
    if (self.controls.hidden) [self reveal];
    else if (self.playing) { [self.hideTimer invalidate]; self.controls.hidden = YES; }
}

- (void)doubleTap:(UITapGestureRecognizer *)tap {
    [self requestSeek:self.time + ([tap locationInView:self.canvas].x < CGRectGetMidX(self.canvas.bounds) ? -10 : 10)];
}

- (BOOL)gestureRecognizerShouldBegin:(UIGestureRecognizer *)gesture {
    if (gesture.view != self.gestureSurface || ![gesture isKindOfClass:UIPanGestureRecognizer.class]) return YES;
    CGPoint speed = [(UIPanGestureRecognizer *)gesture velocityInView:self.canvas];
    return fabs(speed.y)>fabs(speed.x);
}

- (void)adjust:(UIPanGestureRecognizer *)gesture {
    if (gesture.state == UIGestureRecognizerStateBegan) {
        self.gestureVolume = [gesture locationInView:self.canvas].x > CGRectGetMidX(self.canvas.bounds);
        self.gestureValue = self.gestureVolume ? self.volumeSlider.value : UIScreen.mainScreen.brightness;
    }
    if (gesture.state != UIGestureRecognizerStateChanged) return;
    double level = MAX(0, MIN(1, self.gestureValue - [gesture translationInView:self.canvas].y/CGRectGetHeight(self.canvas.bounds)));
    if (self.gestureVolume) {
        [self.volumeSlider setValue:level animated:NO];
        [self.volumeSlider sendActionsForControlEvents:UIControlEventValueChanged];
    } else UIScreen.mainScreen.brightness = level;
}

- (void)displayPosition:(double)time {
    if (self.duration > 0) self.slider.value = time/self.duration;
    NSString *label = Timestamp(time);
    NSString *total = self.duration > 0 ? Timestamp(self.duration) : @"–:–";
    if (![self.durationClock.text isEqual:total]) self.durationClock.text = total;
    if (![self.clock.text isEqual:label]) {
        self.clock.text = label;
        self.slider.accessibilityValue = [NSString stringWithFormat:@"%@ of %@", label,total];
    }
}

- (void)requestSeek:(double)time {
    if (self.loading || self.duration<=0) return;
    self.time = MAX(0, MIN(self.duration,time));
    self.seeking = YES;
    [self displayPosition:self.time];
    if (self.action) self.action(@"seek",@(self.time));
    [self reveal];
}

- (void)accessibleSeek:(UISlider *)slider { [self requestSeek:slider.value*self.duration]; }

- (void)seekGesture:(UIGestureRecognizer *)gesture {
    if (self.loading || self.duration<=0) return;
    CGRect track = [self.slider trackRectForBounds:self.slider.bounds];
    CGFloat thumbRadius = 8;
    CGFloat start = CGRectGetMinX(track)+thumbRadius;
    CGFloat span = MAX(1, CGRectGetWidth(track)-2*thumbRadius);
    CGFloat x = [gesture locationInView:self.slider].x;
    double time = self.duration * MAX(0, MIN(1,(x-start)/span));
    if (gesture.state == UIGestureRecognizerStateCancelled || gesture.state == UIGestureRecognizerStateFailed) {
        self.scrubbing = NO;
        [self displayPosition:self.time];
        [self reveal];
    } else if (gesture.state == UIGestureRecognizerStateEnded) {
        self.scrubbing = NO;
        [self requestSeek:time];
    } else {
        self.scrubbing = YES;
        [self displayPosition:time];
        [self reveal];
    }
}

- (void)pressed:(UIButton *)button {
    NSString *name = button.accessibilityIdentifier ?: @"dismissMenu";
    if ([name isEqual:@"dismissMenu"]) { [self clearMenu]; if (self.action) self.action(name, nil); }
    else if ([name isEqual:@"rewind"]) [self requestSeek:self.time-10];
    else if ([name isEqual:@"forward"]) [self requestSeek:self.time+10];
    else if ([name isEqual:@"skip"] && [self.skipButton.currentTitle isEqual:@"Skip intro"]) {
        NSArray *intro = [self introMarker];
        self.introSkipped = YES;
        self.skipButton.hidden = YES;
        [self requestSeek:[intro.lastObject doubleValue]];
    } else {
        if ([name isEqual:@"skip"]) self.skipButton.hidden = YES;
        if (self.action) self.action(name,[name isEqual:@"skip"] ? @(self.time) : nil);
    }
}

- (NSArray *)introMarker {
    NSArray *intro = self.metadata[@"intro"];
    if (intro.count == 2) return intro;
    NSArray *catalog = self.metadata[@"catalogOutro"];
    if (catalog.count == 2 && fabs([catalog[1] doubleValue]-self.duration)>120) return nil;
    return self.metadata[@"catalogIntro"];
}

- (BOOL)needsFineClockAtTime:(double)time duration:(double)duration {
    if (!self.controls.hidden || self.cues.count || self.scrubbing || !self.skipButton.hidden) return YES;
    NSArray *intro=self.introSkipped?nil:[self introMarker];
    if (intro.count==2 && time>=[intro[0] doubleValue]-2 && time<[intro[1] doubleValue]) return YES;
    if (duration<=0) return YES;
    double credits=[self creditsBoundaryForDuration:duration];
    double next=duration-MIN(45,duration*.05);
    return duration-time<=2 || (credits>0 && fabs(credits-time)<=2) ||
        ([self.metadata[@"hasNext"] boolValue] && fabs(next-time)<=2);
}

- (void)showSkipTitle:(NSString *)title {
    if (![self.skipButton.currentTitle isEqualToString:title])
        [self.skipButton setTitle:title forState:UIControlStateNormal];
    if (self.skipButton.hidden) self.skipButton.hidden=NO;
}

- (void)refreshSkip {
    if (self.loading || !self.panel.hidden || self.duration <= 0) {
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
    self.duration = duration;
    if (confirmed) self.seeking = NO;
    if (!self.seeking) self.time = time;
    if (!self.scrubbing && !self.controls.hidden) [self displayPosition:self.time];
    if (!self.seeking) {
        [self refreshSkip];
        [self updateCaption];
    }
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
    self.caption.font = [UIFont systemFontOfSize:MAX(14,[model[@"size"] doubleValue]) weight:UIFontWeightMedium];
    self.caption.backgroundColor = [UIColor colorWithWhite:0 alpha:[model[@"opacity"] doubleValue]];
    [self updateCaption];
    [self setNeedsLayout];
}

- (void)setEmbeddedCaption:(NSString *)text {
    _embeddedCaption = [text copy];
    [self updateCaption];
}

- (void)updateCaption {
    if (self.embeddedCaption.length && !self.cues.count) {
        if (![self.caption.text isEqual:self.embeddedCaption]) {
            self.caption.text = self.embeddedCaption;
            self.caption.hidden = NO;
            [self setNeedsLayout];
        }
        return;
    }
    if (!self.cues.count && !self.caption.text.length) return;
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
    if (![(self.caption.text ?: @"") isEqual:text]) {
        self.caption.text = text;
        self.caption.hidden = !text.length;
        [self setNeedsLayout];
    }
}

- (void)showMenu:(NSDictionary *)menu {
    NSString *page = menu[@"page"] ?: menu[@"title"];
    BOOL changedPage = self.panel.hidden || ![self.menuPage isEqual:page];
    self.menuPage = page;
    self.menuGeneration++;
    self.rows = menu[@"rows"];
    self.panelTitle.text = menu[@"title"];
    self.panelTitle.hidden = [menu[@"seasonPicker"] boolValue];
    self.seasonButton.hidden = !self.panelTitle.hidden;
    [self.seasonButton setTitle:[menu[@"title"] stringByAppendingString:@" ▾"] forState:UIControlStateNormal];
    self.seasonButton.accessibilityLabel = [NSString stringWithFormat:@"%@, choose season",menu[@"title"]];
    self.panelBack.hidden = ![menu[@"back"] boolValue];
    self.panel.hidden = NO;
    self.skipButton.hidden = YES;
    [self setNeedsLayout];
    [self.table reloadData];
    if (changedPage) {
        [self.table setContentOffset:CGPointMake(0,-self.table.contentInset.top) animated:NO];
        if ([menu[@"focusCurrent"] boolValue]) {
            NSUInteger index = [self.rows indexOfObjectPassingTest:^BOOL(NSDictionary *row, NSUInteger i, BOOL *stop) {
                return [row[@"current"] boolValue];
            }];
            if (index != NSNotFound) {
                [self layoutIfNeeded];
                [self.table scrollToRowAtIndexPath:[NSIndexPath indexPathForRow:index inSection:0]
                                 atScrollPosition:UITableViewScrollPositionMiddle animated:NO];
            }
        }
    }
    [self reveal];
}

- (void)cancelThumbnails {
    for (NSURLSessionDataTask *task in self.thumbnailTasks.allValues) [task cancel];
    [self.thumbnailTasks removeAllObjects];
}

- (void)clearMenu {
    self.menuGeneration++;
    self.panel.hidden = YES;
    self.rows = nil;
    [self cancelThumbnails];
    [self.table reloadData];
    [self refreshSkip];
    [self reveal];
}

- (NSInteger)tableView:(UITableView *)table numberOfRowsInSection:(NSInteger)section { return self.rows.count; }
- (UITableViewCell *)tableView:(UITableView *)table cellForRowAtIndexPath:(NSIndexPath *)path {
    SLPlaybackMenuCell *cell = [table dequeueReusableCellWithIdentifier:@"playback-row" forIndexPath:path];
    NSDictionary *item = self.rows[path.row];
    [cell apply:item];
    for (UIButton *button in @[cell.decrease,cell.increase]) {
        [button removeTarget:self action:@selector(menuStep:) forControlEvents:UIControlEventTouchUpInside];
        [button addTarget:self action:@selector(menuStep:) forControlEvents:UIControlEventTouchUpInside];
    }
    [self updateThumbnail:cell item:item];
    return cell;
}

- (void)menuStep:(UIButton *)button {
    if (button.accessibilityIdentifier && self.action) self.action(@"select",button.accessibilityIdentifier);
}

- (void)updateThumbnail:(SLPlaybackMenuCell *)cell item:(NSDictionary *)item {
    id artwork = item[@"artwork"];
    NSArray *urls = [artwork isKindOfClass:NSArray.class] ? artwork : artwork ? @[artwork] : @[];
    for (NSString *url in urls) {
        UIImage *cached = [self.thumbnails objectForKey:url];
        if (cached) { cell.thumbnail.image = cached;return; }
        if ([self.unavailableThumbnails containsObject:url]) continue;
        NSURL *remote = [NSURL URLWithString:url];
        if (![remote.scheme.lowercaseString isEqual:@"https"] || !remote.host.length) continue;
        if (!self.thumbnailTasks[url]) [self fetchThumbnail:url remote:remote];
        return;
    }
}

- (void)fetchThumbnail:(NSString *)url remote:(NSURL *)remote {
    __weak typeof(self) weakSelf = self;
    __block __weak NSURLSessionDataTask *registeredTask;
    NSURLSessionDataTask *task = [NSURLSession.sharedSession dataTaskWithURL:remote completionHandler:^(NSData *data, NSURLResponse *response, NSError *error) {
        UIImage *image = data.length <= 2*1024*1024 ? Downsample(data,192) : nil;
        dispatch_async(dispatch_get_main_queue(), ^{
            SLPlaybackChrome *view = weakSelf;
            if (!view || view.thumbnailTasks[url] != registeredTask) return;
            [view.thumbnailTasks removeObjectForKey:url];
            if (image) [view.thumbnails setObject:image forKey:url];
            else [view.unavailableThumbnails addObject:url];
            for (NSIndexPath *visible in view.table.indexPathsForVisibleRows) {
                if (visible.row >= view.rows.count) continue;
                SLPlaybackMenuCell *cell = [view.table cellForRowAtIndexPath:visible];
                if (!cell.thumbnail.hidden) [view updateThumbnail:cell item:view.rows[visible.row]];
            }
        });
    }];
    registeredTask = task;
    self.thumbnailTasks[url] = task;
    [task resume];
}

- (void)tableView:(UITableView *)table didSelectRowAtIndexPath:(NSIndexPath *)path {
    [table deselectRowAtIndexPath:path animated:NO];
    NSString *identifier = self.rows[path.row][@"id"];
    if (identifier.length && self.action) self.action(@"select",identifier);
}

- (void)invalidate {
    [self.hideTimer invalidate];
    [self.artworkTask cancel];
    [self cancelThumbnails];
    self.action = nil;
}
@end
