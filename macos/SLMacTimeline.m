#import "SLMacTimeline.h"
#include <math.h>

NSString *SLPlaybackTimestamp(double seconds) {
    long time = isfinite(seconds) && seconds > 0 ? (long)MIN(seconds, 359999) : 0;
    if (time >= 3600) return [NSString stringWithFormat:@"%ld:%02ld:%02ld",time/3600,time/60%60,time%60];
    return [NSString stringWithFormat:@"%ld:%02ld",time/60,time%60];
}

@interface SLMacTimeline ()
@property(nonatomic,readwrite) BOOL dragging;
@property(nonatomic,strong) NSTrackingArea *tracking;
@end

@implementation SLMacTimeline
- (void)updateTrackingAreas {
    [super updateTrackingAreas];
    if (self.tracking) [self removeTrackingArea:self.tracking];
    self.tracking = [[NSTrackingArea alloc] initWithRect:NSZeroRect options:NSTrackingInVisibleRect|
        NSTrackingActiveInKeyWindow|NSTrackingMouseEnteredAndExited|NSTrackingMouseMoved owner:self userInfo:nil];
    [self addTrackingArea:self.tracking];
}
- (void)setFraction:(double)value {
    _fraction = isfinite(value) ? MAX(0,MIN(1,value)) : 0;
    self.needsDisplay = YES;
}
- (void)setBufferedFraction:(double)value {
    _bufferedFraction = isfinite(value) ? MAX(0,MIN(1,value)) : 0;
    self.needsDisplay = YES;
}
- (void)drawRect:(NSRect)dirtyRect {
    NSRect track = NSInsetRect(self.bounds,7,0);
    track.origin.y = NSMidY(track)-2;
    track.size.height = 4;
    NSBezierPath *outline = [NSBezierPath bezierPathWithRoundedRect:track xRadius:2 yRadius:2];
    [NSGraphicsContext saveGraphicsState];
    [outline addClip];
    [[NSColor colorWithWhite:1 alpha:.27] setFill];
    NSRectFillUsingOperation(track, NSCompositingOperationSourceOver);
    NSRect buffered = track;
    buffered.size.width *= self.bufferedFraction;
    [[NSColor colorWithWhite:1 alpha:.22] setFill];
    NSRectFillUsingOperation(buffered, NSCompositingOperationSourceOver);
    NSRect played = track;
    played.size.width *= self.fraction;
    [[NSColor colorWithSRGBRed:.25 green:.58 blue:1 alpha:1] setFill];
    NSRectFill(played);
    [NSGraphicsContext restoreGraphicsState];
    [NSColor.whiteColor setFill];
    [[NSBezierPath bezierPathWithOvalInRect:NSMakeRect(NSMaxX(played)-4.5,NSMidY(track)-4.5,9,9)] fill];
}
- (double)fractionForEvent:(NSEvent *)event {
    NSPoint point = [self convertPoint:event.locationInWindow fromView:nil];
    return MAX(0,MIN(1,(point.x-7)/MAX(1,self.bounds.size.width-14)));
}
- (void)mouseMoved:(NSEvent *)event {
    if (self.preview && self.duration > 0) self.preview([self fractionForEvent:event]*self.duration,YES);
}
- (void)mouseExited:(NSEvent *)event {
    if (!self.dragging && self.preview) self.preview(0,NO);
}
- (void)mouseDown:(NSEvent *)event {
    if (self.duration <= 0) return;
    self.dragging = YES;
    [self mouseDragged:event];
}
- (void)mouseDragged:(NSEvent *)event {
    if (!self.dragging) return;
    self.fraction = [self fractionForEvent:event];
    if (self.preview) self.preview(self.fraction*self.duration,YES);
}
- (void)mouseUp:(NSEvent *)event {
    if (!self.dragging) return;
    [self mouseDragged:event];
    self.dragging = NO;
    if (self.commit) self.commit(self.fraction*self.duration);
    if (self.preview) self.preview(0,NO);
}
@end
