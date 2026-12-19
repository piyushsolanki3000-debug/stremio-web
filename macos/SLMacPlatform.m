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

#import <Security/Security.h>

static NSArray<NSString *> *SLMacCredentialKeys(void) {
    return @[@"liteAuth", @"liteTrakt75"];
}

static NSDictionary *SLMacCredentialQuery(NSString *key) {
    return @{(__bridge id)kSecClass:(__bridge id)kSecClassGenericPassword,
             (__bridge id)kSecAttrService:@"com.stremiolite.macos.playback",
             (__bridge id)kSecAttrAccount:key};
}

void SLMacStoreCredential(NSString *key, id value) {
    if (![SLMacCredentialKeys() containsObject:key]) return;
    NSDictionary *query = SLMacCredentialQuery(key);
    if (value == NSNull.null) {
        SecItemDelete((__bridge CFDictionaryRef)query);
        return;
    }
    if (![value isKindOfClass:NSString.class] || [value length] > 32768) return;
    NSDictionary *attributes = @{(__bridge id)kSecValueData:[value dataUsingEncoding:NSUTF8StringEncoding]};
    OSStatus status = SecItemUpdate((__bridge CFDictionaryRef)query, (__bridge CFDictionaryRef)attributes);
    if (status == errSecItemNotFound) {
        NSMutableDictionary *entry = [query mutableCopy];
        [entry addEntriesFromDictionary:attributes];
        SecItemAdd((__bridge CFDictionaryRef)entry, NULL);
    }
}

NSString *SLMacCredentialScript(void) {
    NSMutableDictionary *values = [NSMutableDictionary dictionary];
    for (NSString *key in SLMacCredentialKeys()) {
        NSMutableDictionary *query = [SLMacCredentialQuery(key) mutableCopy];
        query[(__bridge id)kSecReturnData] = @YES;
        CFTypeRef item = NULL;
        if (SecItemCopyMatching((__bridge CFDictionaryRef)query,&item) == errSecSuccess) {
            NSData *data = CFBridgingRelease(item);
            values[key] = [[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding];
        }
    }
    NSData *data = [NSJSONSerialization dataWithJSONObject:values options:0 error:NULL];
    NSString *json = [[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding] ?: @"{}";
    return [NSString stringWithFormat:
        @"(function(initial){var keys=['liteAuth','liteTrakt75'], p=Storage.prototype, get=p.getItem,set=p.setItem,remove=p.removeItem;"
         "function privateKey(store,key){return store===localStorage && keys.indexOf(key)!==-1;}"
         "function store(key,value){webkit.messageHandlers.stremioMedia.postMessage({action:'macCredential',key:key,value:value});}"
         "p.getItem=function(key){return privateKey(this,key)?(initial[key]||null):get.call(this,key)};"
         "p.setItem=function(key,value){if(!privateKey(this,key))return set.call(this,key,value);initial[key]=String(value);store(key,initial[key])};"
         "p.removeItem=function(key){if(!privateKey(this,key))return remove.call(this,key);delete initial[key];store(key,null)};"
         "keys.forEach(function(key){var old=get.call(localStorage,key);if(old&&!initial[key]){initial[key]=old;store(key,old)}remove.call(localStorage,key)});"
         "})(%@);", json];
}

void SLMacSnapshot(NSView *view, NSString *name) {
    NSString *directory = NSProcessInfo.processInfo.environment[@"STREMIO_MAC_SCREENSHOTS"];
    if (!directory.length || !view.window) return;
    [view layoutSubtreeIfNeeded];
    [view displayIfNeeded];
    NSRect rect = view.bounds;
    CGFloat scale = MAX(2, view.window.backingScaleFactor);
    NSBitmapImageRep *bitmap = [[NSBitmapImageRep alloc] initWithBitmapDataPlanes:NULL
        pixelsWide:(NSInteger)ceil(rect.size.width*scale) pixelsHigh:(NSInteger)ceil(rect.size.height*scale)
        bitsPerSample:8 samplesPerPixel:4 hasAlpha:YES isPlanar:NO colorSpaceName:NSCalibratedRGBColorSpace
        bytesPerRow:0 bitsPerPixel:0];
    if (!bitmap) return;
    bitmap.size = rect.size;
    [view cacheDisplayInRect:rect toBitmapImageRep:bitmap];
    NSData *png = [bitmap representationUsingType:NSBitmapImageFileTypePNG properties:@{}];
    NSString *target = [directory stringByAppendingPathComponent:name];
    if ([png writeToFile:target atomically:YES])
        NSLog(@"Captured AppKit %@ (%.0f × %.0f logical, %.0f× raster)",name,rect.size.width,rect.size.height,scale);
}
