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
        change("#import <UIKit/UIKit.h>", '#import <UIKit/UIKit.h>\n#import "SLPhoneTrailer.h"')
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
        change('    if ([action isEqual:@"batteryReport"]) {','''    if ([action isEqual:@"phoneTrailer"]) {
        SLPhoneShowTrailer(self.window.rootViewController,String(body[@"video"]),String(body[@"title"]));
        return;
    }
    if ([action isEqual:@"batteryReport"]) {''')
    elif name == "SLPlayer.m":
        change('@"--no-osd", @"--avcodec-hw=any"', '@"--no-osd", @"--avcodec-hw=any", @"--no-play-and-pause"')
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
        change("@implementation SLPlaybackChrome", """@implementation SLPlaybackChrome {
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
