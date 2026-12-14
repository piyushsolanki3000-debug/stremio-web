@interface SLPlaybackMenuCell : UITableViewCell
@property(nonatomic,strong) UIImageView *thumbnail;
@property(nonatomic,strong) UILabel *heading;
@property(nonatomic,strong) UILabel *detail;
@property(nonatomic,strong) UIProgressView *progress;
@property(nonatomic,strong) UIImageView *indicator;
@property(nonatomic,strong) UIButton *decrease;
@property(nonatomic,strong) UIButton *increase;
@property(nonatomic,strong) UIStackView *stepper;
@property(nonatomic,strong) UIView *textColumn;
@property(nonatomic,strong) UIStackView *textStack;
@property(nonatomic,strong) NSLayoutConstraint *artSpan;
@property(nonatomic,strong) NSLayoutConstraint *stepSpan;
@property(nonatomic,strong) NSLayoutConstraint *indicatorSpan;
@property(nonatomic,strong) NSLayoutConstraint *rowHeight;
@property(nonatomic,strong) NSLayoutConstraint *topPadding;
@property(nonatomic,strong) NSLayoutConstraint *bottomPadding;
@end

@implementation SLPlaybackMenuCell
- (UILabel *)makeLabel {
    UILabel *label = [UILabel new];
    label.numberOfLines = 0;
    label.lineBreakMode = NSLineBreakByWordWrapping;
    [label setContentCompressionResistancePriority:UILayoutPriorityRequired forAxis:UILayoutConstraintAxisVertical];
    return label;
}

- (instancetype)initWithStyle:(UITableViewCellStyle)style reuseIdentifier:(NSString *)identifier {
    if (!(self=[super initWithStyle:style reuseIdentifier:identifier])) return nil;
    self.backgroundColor = UIColor.clearColor;
    UIView *selected = [UIView new];
    selected.backgroundColor = [UIColor colorWithWhite:.18 alpha:1];
    self.selectedBackgroundView = selected;
    self.thumbnail = [UIImageView new];
    self.thumbnail.contentMode = UIViewContentModeScaleAspectFit;
    self.thumbnail.backgroundColor = [UIColor colorWithWhite:.13 alpha:1];
    self.thumbnail.layer.cornerRadius = 5;
    self.thumbnail.clipsToBounds = YES;
    self.heading = [self makeLabel];
    self.detail = [self makeLabel];
    self.detail.font = [UIFont systemFontOfSize:12];
    self.detail.textColor = [UIColor colorWithWhite:.68 alpha:1];
    self.progress = [[UIProgressView alloc] initWithProgressViewStyle:UIProgressViewStyleDefault];
    self.progress.progressTintColor = UIColor.whiteColor;
    self.progress.translatesAutoresizingMaskIntoConstraints = NO;
    [self.thumbnail addSubview:self.progress];
    self.progress.trackTintColor = [UIColor colorWithWhite:.26 alpha:1];
    self.textStack = [[UIStackView alloc] initWithArrangedSubviews:@[self.heading,self.detail]];
    self.textStack.axis = UILayoutConstraintAxisVertical;
    self.textStack.spacing = 4;
    self.textColumn = [UIView new];
    [self.textColumn addSubview:self.textStack];
    self.indicator = [UIImageView new];
    self.indicator.contentMode = UIViewContentModeCenter;
    self.indicator.tintColor = UIColor.whiteColor;
    self.decrease = [UIButton buttonWithType:UIButtonTypeSystem];
    self.increase = [UIButton buttonWithType:UIButtonTypeSystem];
    [self.decrease setTitle:@"−" forState:UIControlStateNormal];
    [self.increase setTitle:@"+" forState:UIControlStateNormal];
    for (UIButton *button in @[self.decrease,self.increase]) {
        button.tintColor = UIColor.whiteColor;
        button.titleLabel.font = [UIFont systemFontOfSize:19 weight:UIFontWeightSemibold];
    }
    self.stepper = [[UIStackView alloc] initWithArrangedSubviews:@[self.decrease,self.increase]];
    self.stepper.distribution = UIStackViewDistributionFillEqually;
    for (UIView *view in @[self.thumbnail,self.textColumn,self.textStack,self.indicator,self.stepper])
        view.translatesAutoresizingMaskIntoConstraints = NO;
    for (UIView *view in @[self.thumbnail,self.textColumn,self.indicator,self.stepper])
        [self.contentView addSubview:view];
    self.artSpan = [self.textColumn.leadingAnchor constraintEqualToAnchor:self.contentView.leadingAnchor constant:15];
    self.stepSpan = [self.stepper.widthAnchor constraintEqualToConstant:0];
    self.indicatorSpan = [self.indicator.widthAnchor constraintEqualToConstant:0];
    self.rowHeight = [self.contentView.heightAnchor constraintGreaterThanOrEqualToConstant:42];
    self.topPadding = [self.textStack.topAnchor constraintGreaterThanOrEqualToAnchor:self.contentView.topAnchor constant:7];
    self.bottomPadding = [self.textStack.bottomAnchor constraintLessThanOrEqualToAnchor:self.contentView.bottomAnchor constant:-7];
    [NSLayoutConstraint activateConstraints:@[
        [self.progress.leadingAnchor constraintEqualToAnchor:self.thumbnail.leadingAnchor],
        [self.progress.trailingAnchor constraintEqualToAnchor:self.thumbnail.trailingAnchor],
        [self.progress.bottomAnchor constraintEqualToAnchor:self.thumbnail.bottomAnchor],
        [self.progress.heightAnchor constraintEqualToConstant:3],
        self.artSpan, self.stepSpan, self.indicatorSpan, self.rowHeight, self.topPadding, self.bottomPadding,
        [self.thumbnail.leadingAnchor constraintEqualToAnchor:self.contentView.leadingAnchor constant:15],
        [self.thumbnail.centerYAnchor constraintEqualToAnchor:self.contentView.centerYAnchor],
        [self.thumbnail.widthAnchor constraintEqualToConstant:94],
        [self.thumbnail.heightAnchor constraintEqualToConstant:53],
        [self.textColumn.topAnchor constraintEqualToAnchor:self.contentView.topAnchor],
        [self.textColumn.bottomAnchor constraintEqualToAnchor:self.contentView.bottomAnchor],
        [self.textColumn.trailingAnchor constraintEqualToAnchor:self.indicator.leadingAnchor],
        [self.textStack.leadingAnchor constraintEqualToAnchor:self.textColumn.leadingAnchor],
        [self.textStack.trailingAnchor constraintEqualToAnchor:self.textColumn.trailingAnchor constant:-8],
        [self.textStack.centerYAnchor constraintEqualToAnchor:self.contentView.centerYAnchor],
        [self.indicator.trailingAnchor constraintEqualToAnchor:self.stepper.leadingAnchor],
        [self.indicator.centerYAnchor constraintEqualToAnchor:self.contentView.centerYAnchor],
        [self.indicator.heightAnchor constraintEqualToConstant:22],
        [self.stepper.trailingAnchor constraintEqualToAnchor:self.contentView.trailingAnchor constant:-10],
        [self.stepper.centerYAnchor constraintEqualToAnchor:self.contentView.centerYAnchor],
        [self.stepper.heightAnchor constraintEqualToConstant:44]
    ]];
    return self;
}

- (void)apply:(NSDictionary *)item {
    NSString *kind = item[@"kind"];
    BOOL section = [kind isEqual:@"section"];
    BOOL hasArtwork = item[@"artwork"] != nil;
    BOOL selected = [item[@"selected"] boolValue];
    BOOL step = [kind isEqual:@"step"];
    BOOL selectable = item[@"id"] != nil;
    self.selectionStyle = selectable ? UITableViewCellSelectionStyleDefault : UITableViewCellSelectionStyleNone;
    self.backgroundColor = [item[@"current"] boolValue] ? [UIColor colorWithWhite:.13 alpha:1] : UIColor.clearColor;
    self.heading.font = [UIFont systemFontOfSize:section ? 12 : 14 weight:section || selected || hasArtwork ? UIFontWeightSemibold : UIFontWeightRegular];
    self.heading.text = item[@"title"];
    self.heading.textColor = section || (!selectable && !step) ? [UIColor colorWithWhite:.68 alpha:1] : UIColor.whiteColor;
    self.detail.text = item[@"detail"];
    self.detail.hidden = self.detail.text.length == 0;
    NSNumber *progress = item[@"progress"];
    self.progress.hidden = !progress || progress.floatValue <= 0;
    self.progress.progress = progress.floatValue/100;
    self.thumbnail.hidden = !hasArtwork;
    self.thumbnail.image = nil;
    self.artSpan.constant = hasArtwork ? 119 : 15;
    self.rowHeight.constant = hasArtwork ? 65 : section ? 30 : step ? 44 : 40;
    self.topPadding.constant = hasArtwork ? 8 : 6;
    self.bottomPadding.constant = -self.topPadding.constant;
    BOOL drill = [kind isEqual:@"choice"] && [item[@"opens"] boolValue];
    self.indicator.image = selected ? SLPlayerIcon(@"check",17) : drill ? SLPlayerIcon(@"back",15) : nil;
    self.indicator.transform = drill && !selected ? CGAffineTransformMakeRotation(M_PI) : CGAffineTransformIdentity;
    self.indicatorSpan.constant = self.indicator.image ? 24 : 0;
    self.stepper.hidden = !step;
    self.stepSpan.constant = step ? 88 : 0;
    self.decrease.enabled = item[@"decrease"] != nil;
    self.increase.enabled = item[@"increase"] != nil;
    self.decrease.accessibilityIdentifier = item[@"decrease"];
    self.increase.accessibilityIdentifier = item[@"increase"];
    self.decrease.accessibilityLabel = [NSString stringWithFormat:@"Decrease %@",self.heading.text ?: @""];
    self.increase.accessibilityLabel = [NSString stringWithFormat:@"Increase %@",self.heading.text ?: @""];
    self.isAccessibilityElement = !step;
    self.accessibilityLabel = self.heading.text;
    self.accessibilityValue = self.detail.text;
    self.accessibilityTraits = (section ? UIAccessibilityTraitHeader :
        (selectable ? UIAccessibilityTraitButton : UIAccessibilityTraitStaticText)) |
        (selected ? UIAccessibilityTraitSelected : 0);
}
@end
