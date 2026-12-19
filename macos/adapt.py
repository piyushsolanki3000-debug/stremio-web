#!/usr/bin/env python3
"""Generate the desktop build from the verified iPad source."""
from pathlib import Path
import sys

out = Path(sys.argv[1])
out.mkdir(parents=True, exist_ok=True)
for name in ('SLPlayer.h', 'SLPlayer.m', 'main.m'):
    source = Path('native', name).read_text()
    def change(old, new):
        global source
        if old not in source:
            raise ValueError(f'{name}: iPad source changed: {old[:70]}')
        source = source.replace(old, new)
    if name != 'SLPlayer.m': change('#import <UIKit/UIKit.h>', '#import "SLMacPlatform.h"')
    for old, new in [('UIViewController','NSViewController'),('UIView','NSView'),
                     ('UIViewAutoresizingFlexibleWidth','NSViewWidthSizable'),
                     ('UIViewAutoresizingFlexibleHeight','NSViewHeightSizable')]:
        if old in source:
            change(old,new)
    source = source.replace('NSViewAutoresizingFlexibleWidth','NSViewWidthSizable').replace('NSViewAutoresizingFlexibleHeight','NSViewHeightSizable')
    if name == 'SLPlayer.m':
        change('<MobileVLCKit/MobileVLCKit.h>', '<VLCKit/VLCKit.h>')
        change('        self.modalPresentationStyle = UIModalPresentationFullScreen;','')
        change('- (void)viewDidLoad {','- (void)loadView { self.view = [[NSView alloc] initWithFrame:NSMakeRect(0,0,1100,700)]; }\n\n- (void)viewDidLoad {')
        change('    self.view.backgroundColor = UIColor.blackColor;', '    self.view.wantsLayer = YES;\n    self.view.layer.backgroundColor = NSColor.blackColor.CGColor;')
        change('    self.surface.userInteractionEnabled = NO;', '    self.surface.wantsLayer = YES;')
        change('- (void)viewDidLayoutSubviews', '- (void)viewDidLayout')
        change('[super viewDidLayoutSubviews]', '[super viewDidLayout]')
        start = source.index('    CGSize size = self.view.bounds.size;')
        end = source.index('    [CATransaction begin];',start)
        source = source[:start]+'    self.surface.frame = self.view.bounds;\n'+source[end:]
        change('    self.vlc.libraryInstance.loggers = nil;', '')

        start = source.index('    AVAudioSession *audio')
        end = source.index('    self.startupStarted',start)
        source = source[:start]+source[end:]
        change('UIApplication.sharedApplication.applicationState == UIApplicationStateBackground','NSApplication.sharedApplication.isHidden')
        change('@"interface":@"UIKit"','@"interface":@"AppKit"')
        change('    if (self.startupStarted>0) [AVAudioSession.sharedInstance setActive:NO withOptions:AVAudioSessionSetActiveOptionNotifyOthersOnDeactivation error:NULL];','')
        change('    [self willMoveToParentViewController:nil];','')
    if name == 'main.m':
        change('App : UIResponder <UIApplicationDelegate','App : NSObject <NSApplicationDelegate')
        change('UIWindow','NSWindow')
        change('UINavigationController *traktNavigation','NSWindow *traktNavigation')
        start=source.index('- (NSViewController *)childViewControllerForStatusBarHidden')
        end=source.index('@end',start)
        source=source[:start]+'- (void)loadView { self.view = [[NSView alloc] initWithFrame:NSMakeRect(0,0,1100,700)]; }\n'+source[end:]
        change('self.window.rootViewController','self.window.contentViewController')
        for line in ['    [root setNeedsStatusBarAppearanceUpdate];','    [NSViewController attemptRotationToDeviceOrientation];',
                     '    [player didMoveToParentViewController:root];']:
            change(line,'')
        change('UINavigationController *navigation','NSWindow *navigation')
        change('[navigation dismissViewControllerAnimated:YES completion:nil]','[navigation orderOut:nil]')
        start=source.index('    NSViewController *controller = [NSViewController new];',source.index('- (void)connectTrakt:'))
        end=source.index('    [self.traktWeb loadRequest:',start)
        source=source[:start]+'''    NSViewController *controller = [NSViewController new];
    controller.view = self.traktWeb;
    self.traktNavigation = [NSWindow windowWithContentViewController:controller];
    self.traktNavigation.title = @"Connect Trakt";
    [self.traktNavigation setContentSize:NSMakeSize(740, 580)];
    [self.traktNavigation makeKeyAndOrderFront:nil];
'''+source[end:]
        change(' || self.window.contentViewController.presentedViewController','')
        change('UIApplication.sharedApplication.applicationState == UIApplicationStateBackground','NSApplication.sharedApplication.isHidden')
        change('UIPasteboard.generalPasteboard.string = report','SLMacCopy(report)')
        change('[UIApplication.sharedApplication openURL:url options:@{} completionHandler:nil]','[NSWorkspace.sharedWorkspace openURL:url]')
        change('- (BOOL)application:(UIApplication *)application didFinishLaunchingWithOptions:(NSDictionary *)options {','- (void)applicationDidFinishLaunching:(NSNotification *)notification {')
        change('    self.window = [[NSWindow alloc] initWithFrame:UIScreen.mainScreen.bounds];','''    self.window = [[NSWindow alloc] initWithContentRect:NSMakeRect(0,0,1100,700)
        styleMask:NSWindowStyleMaskTitled|NSWindowStyleMaskClosable|NSWindowStyleMaskMiniaturizable|NSWindowStyleMaskResizable
        backing:NSBackingStoreBuffered defer:NO];
    self.window.title = @"Stremio Lite";
    self.window.minSize = NSMakeSize(560, 380);
    self.window.collectionBehavior = NSWindowCollectionBehaviorFullScreenPrimary;
    [self.window center];
    SLMacInstallMenu();
''')
        change('    root.view.backgroundColor = UIColor.blackColor;', '    root.view.wantsLayer = YES;\n    root.view.layer.backgroundColor = NSColor.blackColor.CGColor;')
        change('    config.allowsInlineMediaPlayback = YES;','')
        for line in ['    self.web.backgroundColor = UIColor.clearColor;', '    self.web.scrollView.backgroundColor = UIColor.clearColor;', '    self.web.opaque = NO;']:
            change(line,'')
        change('    UILayoutGuide *safe = root.view.safeAreaLayoutGuide;', '    NSView *safe = root.view;')
        change('    [self.window makeKeyAndVisible];','    [self.window makeKeyAndOrderFront:nil];')
        start=source.index('    return YES;',source.index('- (void)applicationDidFinishLaunching:'))
        source=source[:start]+'''    [NSApplication.sharedApplication activateIgnoringOtherApps:YES];
}
- (BOOL)applicationShouldTerminateAfterLastWindowClosed:(NSApplication *)sender { return YES; }
@end

int main(int argc, char **argv) {
    @autoreleasepool {
        NSApplication *application = NSApplication.sharedApplication;
        [application setActivationPolicy:NSApplicationActivationPolicyRegular];
        App *delegate = [App new];
        application.delegate = delegate;
        [application run];
    }
    return 0;
}
'''
    (out / name).write_text(source)
