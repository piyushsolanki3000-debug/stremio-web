#import <AppKit/AppKit.h>
#import <QuartzCore/QuartzCore.h>

#define UIApplicationDidEnterBackgroundNotification NSApplicationDidHideNotification
#define UIApplicationDidBecomeActiveNotification NSApplicationDidBecomeActiveNotification
#define UIScreenBrightnessDidChangeNotification @"SLMacBrightnessUnavailable"
#define UIDeviceBatteryStateDidChangeNotification @"SLMacBatteryState"
#define UIDeviceBatteryLevelDidChangeNotification @"SLMacBatteryLevel"
enum { UIDeviceBatteryStateUnplugged = 1 };
@interface UIDevice : NSObject
+ (instancetype)currentDevice;
@property BOOL batteryMonitoringEnabled;
@property(readonly) double batteryLevel;
@property(readonly) NSInteger batteryState;
@property(readonly) NSString *model;
@property(readonly) NSString *systemVersion;
@end
@interface UIScreen : NSObject
+ (instancetype)mainScreen;
@property(readonly) double brightness;
@end
void SLMacCopy(NSString *value);
void SLMacInstallMenu(void);
NSString *SLMacCredentialScript(void);
void SLMacStoreCredential(NSString *key, id value);
void SLMacSnapshot(NSView *view, NSString *name);
