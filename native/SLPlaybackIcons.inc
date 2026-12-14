// Paths use the same 24-point coordinate system as the web player icons.
static void SLStroke(CGContextRef context, const CGPoint *points, NSUInteger count, BOOL closed, BOOL filled) {
    CGContextBeginPath(context);
    CGContextAddLines(context, points, count);
    if (closed) CGContextClosePath(context);
    if (filled) CGContextFillPath(context);
    else CGContextStrokePath(context);
}

#define SL_PATH(closed, filled, ...) do { \
    const CGPoint points[] = {__VA_ARGS__}; \
    SLStroke(context, points, sizeof(points)/sizeof(points[0]), closed, filled); \
} while (0)

static UIImage *SLPlayerIcon(NSString *name, CGFloat size) {
    static NSMutableDictionary<NSString *, UIImage *> *icons;
    static dispatch_once_t once;
    dispatch_once(&once, ^{ icons = [NSMutableDictionary dictionary]; });
    NSString *key = [NSString stringWithFormat:@"%@-%.0f", name, size];
    if (icons[key]) return icons[key];
    UIGraphicsBeginImageContextWithOptions(CGSizeMake(size,size), NO, 0);
    CGContextRef context = UIGraphicsGetCurrentContext();
    CGContextScaleCTM(context, size/24, size/24);
    CGContextSetStrokeColorWithColor(context, UIColor.whiteColor.CGColor);
    CGContextSetFillColorWithColor(context, UIColor.whiteColor.CGColor);
    CGContextSetLineWidth(context, 1.75);
    CGContextSetLineCap(context, kCGLineCapRound);
    CGContextSetLineJoin(context, kCGLineJoinRound);
    if ([name isEqual:@"play"]) {
        SL_PATH(YES, YES, {6,3},{21,12},{6,21});
    } else if ([name isEqual:@"pause"]) {
        CGContextFillRect(context, CGRectMake(6,4,4,16));
        CGContextFillRect(context, CGRectMake(14,4,4,16));
    } else if ([name isEqual:@"previous"] || [name isEqual:@"next"]) {
        if ([name isEqual:@"previous"]) { CGContextTranslateCTM(context,24,0); CGContextScaleCTM(context,-1,1); }
        SL_PATH(YES, NO, {5,5},{17,12},{5,19});
        SL_PATH(NO, NO, {19,5},{19,19});
    } else if ([name isEqual:@"rewind"] || [name isEqual:@"forward"]) {
        CGContextSaveGState(context);
        if ([name isEqual:@"forward"]) { CGContextTranslateCTM(context,24,0); CGContextScaleCTM(context,-1,1); }
        CGContextMoveToPoint(context,4.3,10);
        CGContextAddArc(context,12,12,8,-2.90,2.35,0);
        CGContextStrokePath(context);
        SL_PATH(NO, NO, {4,4},{4,10},{10,10});
        CGContextRestoreGState(context);
        NSString *count = @"10";
        NSDictionary *style = @{NSFontAttributeName:[UIFont monospacedDigitSystemFontOfSize:8 weight:UIFontWeightSemibold],
            NSForegroundColorAttributeName:UIColor.whiteColor};
        [count drawAtPoint:CGPointMake((24-[count sizeWithAttributes:style].width)/2,8) withAttributes:style];
    } else if ([name isEqual:@"subtitles"]) {
        [[UIBezierPath bezierPathWithRoundedRect:CGRectMake(3,5,18,14) cornerRadius:2] stroke];
        SL_PATH(NO, NO, {6,11},{11,11});
        SL_PATH(NO, NO, {14,11},{18,11});
        SL_PATH(NO, NO, {6,15},{9,15});
        SL_PATH(NO, NO, {12,15},{18,15});
    } else if ([name isEqual:@"audio"]) {
        SL_PATH(YES, NO, {11,5},{6,9},{3,9},{3,15},{6,15},{11,19});
        CGContextAddArc(context,13,12,4,-.8,.8,0);
        CGContextStrokePath(context);
        CGContextAddArc(context,13,12,8,-.8,.8,0);
        CGContextStrokePath(context);
    } else if ([name isEqual:@"episodes"]) {
        [[UIBezierPath bezierPathWithRoundedRect:CGRectMake(3,4,18,12) cornerRadius:2] stroke];
        SL_PATH(NO, NO, {6,20},{18,20});
        SL_PATH(YES, NO, {10,8},{15,10},{10,13});
    } else if ([name isEqual:@"sources"]) {
        SL_PATH(NO, NO, {4,6},{6,6});
        SL_PATH(NO, NO, {10,6},{20,6});
        SL_PATH(NO, NO, {4,12},{13,12});
        SL_PATH(NO, NO, {17,12},{20,12});
        SL_PATH(NO, NO, {4,18},{20,18});
        CGContextStrokeEllipseInRect(context,CGRectMake(6,4,4,4));
        CGContextStrokeEllipseInRect(context,CGRectMake(13,10,4,4));
    } else if ([name isEqual:@"battery"] || [name isEqual:@"batteryOn"]) {
        UIBezierPath *outline=[UIBezierPath bezierPathWithRoundedRect:CGRectMake(2,6,18,12) cornerRadius:2];
        outline.lineWidth=1.75;
        [outline stroke];
        SL_PATH(NO, NO, {22,10},{22,14});
        if ([name isEqual:@"batteryOn"]) SL_PATH(NO, NO, {6,12},{9,15},{15,9});
    } else if ([name isEqual:@"check"]) {
        SL_PATH(NO, NO, {5,12},{10,17},{19,7});
    } else if ([name isEqual:@"back"]) {
        SL_PATH(NO, NO, {15,5},{8,12},{15,19});
    } else {
        SL_PATH(NO, NO, {6,6},{18,18});
        SL_PATH(NO, NO, {18,6},{6,18});
    }
    UIImage *image = [UIGraphicsGetImageFromCurrentImageContext() imageWithRenderingMode:UIImageRenderingModeAlwaysTemplate];
    UIGraphicsEndImageContext();
    if (image) icons[key] = image;
    return image;
}
#undef SL_PATH
