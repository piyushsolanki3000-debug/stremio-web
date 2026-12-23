"""Adapt only the iPhone native chrome. Playback routing and media state stay shared."""
from pathlib import Path
import sys

out = Path(sys.argv[1])
for name in ("SLPlaybackChrome.m", "SLPlayer.m"):
    source = Path("native", name).read_text()

    def change(old, new):
        global source
        if source.count(old) != 1:
            raise ValueError(f"{name}: unexpected marker {old[:80]}")
        source = source.replace(old, new, 1)

    if name == "SLPlayer.m":
        change('#import "SLPlaybackChrome.h"', '''#import "SLPlaybackChrome.h"
@interface SLPlaybackChrome (PIPhoneGeometry)
- (void)setPhoneVideoSize:(CGSize)size;
- (CGSize)phoneVideoSize;
@end''')
        change('    [CATransaction commit];', '    [CATransaction commit];\n    [self updatePhoneVideoGeometry];')
        change('        self.ready = YES;', '        self.ready = YES;\n        [self updatePhoneVideoGeometry];')
        change('    [self.chrome updateTime:time duration:duration confirmed:NO];',
            '    if (CGSizeEqualToSize(self.chrome.phoneVideoSize,CGSizeZero)) [self updatePhoneVideoGeometry];\n'
            '    [self.chrome updateTime:time duration:duration confirmed:NO];')
        change('- (void)tick {', '''- (void)updatePhoneVideoGeometry {
    CGSize size = self.vlc ? self.vlc.videoSize : self.apple.currentItem.presentationSize;
    if (size.width > 0 && size.height > 0) [self.chrome setPhoneVideoSize:size];
}

- (void)tick {''')
    else:
        source = '#import "PIPhoneGeometry.h"\n' + source
        change('@property(nonatomic,strong) UIView *canvas;', '@property(nonatomic,strong) UIView *canvas;\n@property CGSize phoneVideoSize;')
        change('    CGFloat panelWidth = MIN(380, w*.49);', '''    UIEdgeInsets insets = rotate ? UIEdgeInsetsZero : self.safeAreaInsets;
    CGFloat left = MAX(14,insets.left+6), right = MAX(14,insets.right+6);
    CGFloat top = insets.top, bottom = insets.bottom;
    CGFloat panelWidth = MIN(360, w*.49);''')
        for old, new in [
            ("CGRectMake(w-panelWidth,0,panelWidth,h)", "CGRectMake(w-panelWidth-right+6,top,panelWidth,h-top-bottom)"),
            ("CGRectMake(0,52,panelWidth,h-52)", "CGRectMake(0,52,panelWidth,h-top-bottom-52)"),
            ("CGRectMake(MAX(w-298,0),4,288,44)", "CGRectMake(MAX(w-288-right,0),top+4,288,44)"),
            ("CGRectMake(20,6,MAX(w-330,60),23)", "CGRectMake(left,top+6,MAX(w-left-right-302,60),23)"),
            ("CGRectMake(20,29,MAX(w-330,60),18)", "CGRectMake(left,top+29,MAX(w-left-right-302,60),18)"),
                                    ("CGRectMake(20,h-91,100,23)", "CGRectMake(left,h-bottom-53,100,17)"),
            ("CGRectMake(w-120,h-91,100,23)", "CGRectMake(w-right-100,h-bottom-53,100,17)"),
            ("CGRectMake(w-112,10,96,44)", "CGRectMake(w-right-96,top+10,96,44)"),
            ("CGRectMake(w-164,h*.67,144,44)", "CGRectMake(w-right-144,h*.67,144,44)"),
            ("CGRectMake(20,h-51,w-40,30)", "CGRectMake(left,h-bottom-46,w-left-right,30)"),
            ("The 56-point gesture surface is independent of the visible 7-point track.", "The 44-point gesture surface is independent of the visible 4-point track."),
            ("floor((CGRectGetHeight(bounds)-7)/2), CGRectGetWidth(bounds), 7", "floor((CGRectGetHeight(bounds)-4)/2), CGRectGetWidth(bounds), 4"),
            ("CGSizeMake(16,16)", "CGSizeMake(10,10)"),
            ("CGRectMake(0,0,16,16)", "CGRectMake(0,0,10,10)"),
            ("CGFloat thumbRadius = 8;", "CGFloat thumbRadius = 5;"),
        ]:
            change(old, new)
        change("    CGFloat transportWidth = MIN(340,w*.68);\n    self.transport.frame = CGRectMake((w-transportWidth)/2,h-58,transportWidth,50);",
            "    PIPhoneRect transport = PIPhoneTransportFrame(w,h,bottom);\n"
            "    self.transport.frame = CGRectMake(transport.x,transport.y,transport.width,transport.height);")
        change("    seekTarget.frame = CGRectMake(20,h-137,w-40,56);",
            "    PIPhoneRect seek = PIPhoneSeekFrame(w,h,left,right,bottom);\n"
            "    seekTarget.frame = CGRectMake(seek.x,seek.y,seek.width,seek.height);")
        change('    CGFloat maxWidth = w*.84;\n    CGSize captionSize = [self.caption sizeThatFits:CGSizeMake(maxWidth,h*.4)];\n    CGFloat width = MIN(maxWidth,captionSize.width+20), height = captionSize.height+8;\n    self.caption.frame = CGRectMake((w-width)/2,h-125-height-position*18,width,height);', '''    PIPhoneRect video = PIPhoneVisibleVideo(w,h,self.phoneVideoSize.width,self.phoneVideoSize.height);
    PIPhoneRect safe = PIPhoneIntersect(video,(PIPhoneRect){left,top,MAX(0,w-left-right),MAX(0,h-top-bottom)});
    CGFloat maxWidth = safe.width*.86;
    CGSize captionSize = [self.caption sizeThatFits:CGSizeMake(MAX(1,maxWidth-16),CGFLOAT_MAX)];
    CGFloat width = MIN(maxWidth,ceil(captionSize.width)+16);
    CGFloat height = MIN(safe.height,ceil(captionSize.height)+8);
    CGFloat y = PIPhoneCaptionY(safe,height,position*14,CGRectGetMidY(seekTarget.frame)-4,!self.controls.hidden);
    self.caption.frame = CGRectMake(safe.x+(safe.width-width)/2,y,width,height);''')
        change('- (void)reveal {', '''- (void)setPhoneVideoSize:(CGSize)size {
    if (CGSizeEqualToSize(_phoneVideoSize,size)) return;
    _phoneVideoSize = size;
    [self setNeedsLayout];
}

- (void)safeAreaInsetsDidChange {
    [super safeAreaInsetsDidChange];
    [self setNeedsLayout];
}

- (void)reveal {''')
        for line in [
            '    self.controls.hidden = loading;',
            '    self.controls.hidden = self.loading || !self.panel.hidden;',
        ]:
            change(line, line+'\n    [self setNeedsLayout];')
        change('        weakSelf.controls.hidden = YES;', '        weakSelf.controls.hidden = YES;\n        [weakSelf setNeedsLayout];')
        change('self.controls.hidden = YES; }', 'self.controls.hidden = YES; [self setNeedsLayout]; }')
    (out / name).write_text(source)
