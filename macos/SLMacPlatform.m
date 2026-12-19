#import "SLMacPlatform.h"
#import <IOKit/ps/IOPowerSources.h>
#import <IOKit/ps/IOPSKeys.h>

@implementation UIDevice
+ (instancetype)currentDevice {
    static UIDevice *device;
    static dispatch_once_t once;
    dispatch_once(&once, ^{ device = [UIDevice new]; });
    return device;
}
- (NSDictionary *)power {
    id snapshot = CFBridgingRelease(IOPSCopyPowerSourcesInfo());
    NSArray *sources = CFBridgingRelease(IOPSCopyPowerSourcesList((__bridge CFTypeRef)snapshot));
    for (id source in sources) {
        NSDictionary *power = (__bridge NSDictionary *)IOPSGetPowerSourceDescription((__bridge CFTypeRef)snapshot, (__bridge CFTypeRef)source);
        if ([power[@kIOPSTypeKey] isEqual:@kIOPSInternalBatteryType]) return power;
    }
    return nil;
}
- (double)batteryLevel {
    NSDictionary *power = self.power;
    double maximum = [power[@kIOPSMaxCapacityKey] doubleValue];
    return maximum > 0 ? [power[@kIOPSCurrentCapacityKey] doubleValue] / maximum : -1;
}
- (NSInteger)batteryState {
    NSString *state = self.power[@kIOPSPowerSourceStateKey];
    return [state isEqual:@kIOPSBatteryPowerValue] ? 1 : ([state isEqual:@kIOPSACPowerValue] ? 2 : 0);
}
- (NSString *)model { return @"Apple Silicon Mac"; }
- (NSString *)systemVersion { return NSProcessInfo.processInfo.operatingSystemVersionString; }
@end
@implementation UIScreen
+ (instancetype)mainScreen { return [UIScreen new]; }
- (double)brightness { return -1; }
@end

void SLMacCopy(NSString *value) {
    [NSPasteboard.generalPasteboard clearContents];
    [NSPasteboard.generalPasteboard setString:value forType:NSPasteboardTypeString];
}
void SLMacInstallMenu(void) {
    NSMenu *bar = [NSMenu new];
    NSMenuItem *application = [NSMenuItem new];
    NSMenu *menu = [[NSMenu alloc] initWithTitle:@"Stremio Lite"];
    [menu addItemWithTitle:@"Quit Stremio Lite" action:@selector(terminate:) keyEquivalent:@"q"];
    application.submenu = menu;
    [bar addItem:application];
    NSMenuItem *view = [NSMenuItem new];
    view.submenu = [[NSMenu alloc] initWithTitle:@"View"];
    NSMenuItem *full = [view.submenu addItemWithTitle:@"Toggle Full Screen" action:@selector(toggleFullScreen:) keyEquivalent:@"f"];
    full.keyEquivalentModifierMask = NSEventModifierFlagControl | NSEventModifierFlagCommand;
    [bar addItem:view];
    NSApp.mainMenu = bar;
}
