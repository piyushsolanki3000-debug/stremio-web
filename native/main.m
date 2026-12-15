#import <pthread.h>
#import <UIKit/UIKit.h>
#import <WebKit/WebKit.h>
#import "SLDownloads.h"
#import "SLPlayer.h"
#import "SLBatteryPolicy.h"
#import <math.h>
#import <sys/resource.h>
#import <mach/mach.h>

static NSString *String(id value) {
    return [value isKindOfClass:NSString.class] ? value : @"";
}

static double Number(id value) {
    return [value isKindOfClass:NSNumber.class] ? [value doubleValue] : 0;
}

static NSURL *HTTPSURL(id value) {
    NSURL *url = [NSURL URLWithString:String(value)];
    return [url.scheme.lowercaseString isEqual:@"https"] && url.host.length && !url.user &&
        !url.password && (!url.port || [url.port isEqual:@443]) ? url : nil;
}

@interface App : UIResponder <UIApplicationDelegate, WKScriptMessageHandler, WKNavigationDelegate, NSURLSessionTaskDelegate>
@property(nonatomic,strong) UIWindow *window;
@property(nonatomic,strong) SLPlayer *player;
@property(nonatomic,copy) NSString *playerToken;
@property(nonatomic,strong) WKWebView *web;
@property(nonatomic,strong) NSURL *shellURL;
@property(nonatomic,strong) SLDownloads *downloads;
@property(nonatomic,strong) NSURLSession *accounts;
@property(nonatomic,strong) WKWebView *traktWeb;
@property(nonatomic,strong) UINavigationController *traktNavigation;
@property(nonatomic,strong) NSMutableDictionary *batterySession;
@property(nonatomic,copy) NSString *batteryToken;
@property(nonatomic,strong) NSDictionary *batterySegmentStart;
@property(nonatomic,strong) NSMutableOrderedSet<NSString *> *batteryReasons;
@property double batterySeconds;
@property double batteryDrain;
@property BOOL batteryPaused;
@property NSUInteger batteryLevelChanges;
@property double latestBatteryChange;
@property double lastBatterySessionEnd;
@property double minimumBatteryBrightness;
@property double maximumBatteryBrightness;
@property BOOL batteryBackground;
@property NSUInteger batteryBridgeToWeb;
@property NSUInteger batteryBridgeFromWeb;
@end

@interface SLRootController : UIViewController
@property(nonatomic,weak) SLPlayer *playback;
@end
@implementation SLRootController
- (UIViewController *)childViewControllerForStatusBarHidden { return self.playback; }
- (UIInterfaceOrientationMask)supportedInterfaceOrientations {
    return self.playback ? UIInterfaceOrientationMaskLandscape : UIInterfaceOrientationMaskAll;
}
@end

@implementation App
- (NSDictionary *)batterySample {
    UIDevice *device = UIDevice.currentDevice;
    struct rusage usage = {0};
    getrusage(RUSAGE_SELF, &usage);
    double cpu = usage.ru_utime.tv_sec + usage.ru_utime.tv_usec / 1e6 + usage.ru_stime.tv_sec + usage.ru_stime.tv_usec / 1e6;
    mach_task_basic_info_data_t info = {0};
    mach_msg_type_number_t count = MACH_TASK_BASIC_INFO_COUNT;
    kern_return_t result = task_info(mach_task_self(), MACH_TASK_BASIC_INFO, (task_info_t)&info, &count);
    return @{@"battery": @(device.batteryLevel), @"charging": @(device.batteryState),
        @"uptime": @(NSProcessInfo.processInfo.systemUptime), @"cpuSeconds": @(cpu),
        @"memoryMB": @(result == KERN_SUCCESS ? info.resident_size / 1048576.0 : -1),
        @"brightness": @(UIScreen.mainScreen.brightness), @"thermal": @(NSProcessInfo.processInfo.thermalState)};
}
- (BOOL)batteryEnabled {
    return ![NSUserDefaults.standardUserDefaults objectForKey:@"liteBatteryEnabled"] ||
        [NSUserDefaults.standardUserDefaults boolForKey:@"liteBatteryEnabled"];
}
- (NSString *)batteryVersion {
    NSDictionary *info = NSBundle.mainBundle.infoDictionary;
    return [NSString stringWithFormat:@"%@ Build %@", info[@"CFBundleShortVersionString"], info[@"CFBundleVersion"]];
}
- (void)addBatteryMetrics:(NSDictionary *)entry toBucket:(NSMutableDictionary *)bucket {
    SLBatteryTotals metrics = {
        Number(bucket[@"seconds"]), Number(bucket[@"drain"]),
        Number(bucket[@"benchmarkSeconds"]), Number(bucket[@"benchmarkDrain"]),
        (unsigned)Number(bucket[@"eligibleSessions"]), (unsigned)Number(bucket[@"benchmarkSessions"])
    };
    if (![entry[@"eligible"] boolValue]) return;
    NSDictionary *start=entry[@"start"], *end=entry[@"end"];
    if (!SLBatteryAccumulate(&metrics, Number(start[@"uptime"]), Number(end[@"uptime"]), 0,
        Number(entry[@"observedSeconds"]), Number(entry[@"observedDrain"]), [entry[@"valid"] boolValue])) return;
    bucket[@"seconds"]=@(metrics.seconds);
    bucket[@"drain"]=@(metrics.drain);
    bucket[@"benchmarkSeconds"]=@(metrics.benchmarkSeconds);
    bucket[@"benchmarkDrain"]=@(metrics.benchmarkDrain);
    bucket[@"eligibleSessions"]=@(metrics.eligibleSessions);
    bucket[@"benchmarkSessions"]=@(metrics.benchmarkSessions);
}

- (void)addBatteryEntry:(NSDictionary *)entry toTotals:(NSMutableDictionary *)totals {
    NSString *version = String(entry[@"version"]);
    if (!version.length) version = @"Unversioned";
    NSMutableDictionary *bucket = [totals[version] mutableCopy] ?: [NSMutableDictionary dictionary];
    if (entry[@"eligible"]) {
        bucket[@"sessions"]=@(Number(bucket[@"sessions"])+1);
        [self addBatteryMetrics:entry toBucket:bucket];
        NSDictionary *engine=entry[@"engine"];
        NSMutableDictionary *categories=[bucket[@"categories"] mutableCopy] ?: [NSMutableDictionary dictionary];
        NSMutableArray *labels=[NSMutableArray array];
        NSString *engineName=String(engine[@"engine"]), *path=String(engine[@"path"]), *format=String(engine[@"format"]);
        if ([engineName isEqual:@"AVPlayer"] || [engineName isEqual:@"FSPlayer"]) [labels addObject:engineName];
        if ([path isEqual:@"Direct AVPlayer"] || [path isEqual:@"Direct FSPlayer"]) [labels addObject:path];
        if (engine[@"saverAtStart"]) [labels addObject:[engine[@"saverAtStart"] boolValue]?@"Battery Saver ON":@"Battery Saver OFF"];
        if ([format isEqual:@"mp4"]) [labels addObject:@"Direct MP4"];
        else if ([format isEqual:@"mkv"]) [labels addObject:@"Direct MKV"];
        NSUInteger width=[engine[@"pixelWidth"] unsignedIntegerValue], height=[engine[@"pixelHeight"] unsignedIntegerValue];
        // Cropped widescreen fixtures retain their encoded width.
        if (width>=1850 || height>=1040) [labels addObject:@"1080p"];
        else if (width>=1240 || height>=700) [labels addObject:@"720p"];
        for (NSString *label in labels) {
            NSMutableDictionary *sample=[categories[label] mutableCopy] ?: [NSMutableDictionary dictionary];
            [self addBatteryMetrics:entry toBucket:sample];
            categories[label]=sample;
        }
        bucket[@"categories"]=categories;
        totals[version]=bucket;
        return;
    }
    double seconds = Number(entry[@"observedSeconds"]), drain = Number(entry[@"observedDrain"]);
    if (!entry[@"observedSeconds"]) {
        NSDictionary *start = entry[@"start"], *end = entry[@"end"];
        // Old interruption flags do not distinguish a pause from a charging interval.
        if (![entry[@"interrupted"] boolValue] &&
            [start[@"charging"] integerValue] == UIDeviceBatteryStateUnplugged &&
            [end[@"charging"] integerValue] == UIDeviceBatteryStateUnplugged &&
            Number(start[@"battery"]) >= Number(end[@"battery"]) && Number(end[@"battery"]) >= 0) {
            seconds = MAX(0, Number(entry[@"seconds"]));
            drain = (Number(start[@"battery"]) - Number(end[@"battery"])) * 100;
        }
    }
    bucket[@"sessions"] = @(Number(bucket[@"sessions"]) + 1);
    bucket[@"seconds"] = @(Number(bucket[@"seconds"]) + seconds);
    bucket[@"drain"] = @(Number(bucket[@"drain"]) + drain);
    if ([entry[@"valid"] boolValue] && seconds > 0) {
        bucket[@"benchmarkSeconds"] = @(Number(bucket[@"benchmarkSeconds"]) + seconds);
        bucket[@"benchmarkDrain"] = @(Number(bucket[@"benchmarkDrain"]) + drain);
    }
    NSString *engine = String(entry[@"engine"][@"path"]);
    if (!engine.length) engine = String(entry[@"engine"][@"engine"]);
    if (engine.length && ![engine isEqual:@"Unavailable"]) {
        NSMutableDictionary *engines = [bucket[@"engines"] mutableCopy] ?: [NSMutableDictionary dictionary];
        NSMutableDictionary *engineBucket = [engines[engine] mutableCopy] ?: [NSMutableDictionary dictionary];
        engineBucket[@"seconds"] = @(Number(engineBucket[@"seconds"]) + seconds);
        engineBucket[@"drain"] = @(Number(engineBucket[@"drain"]) + drain);
        engineBucket[@"sessions"] = @(Number(engineBucket[@"sessions"]) + 1);
        engines[engine] = engineBucket;
        bucket[@"engines"] = engines;
    }
    totals[version] = bucket;
}
- (NSMutableDictionary *)batteryTotals {
    NSUserDefaults *defaults = NSUserDefaults.standardUserDefaults;
    NSDictionary *saved = [defaults dictionaryForKey:@"liteBatteryTotalsV2"];
    if (saved) return [saved mutableCopy];
    NSMutableDictionary *totals = [NSMutableDictionary dictionary];
    for (NSDictionary *entry in [defaults arrayForKey:@"liteBatterySessions"] ?: @[])
        [self addBatteryEntry:entry toTotals:totals];
    [defaults setObject:totals forKey:@"liteBatteryTotalsV2"];
    return totals;
}
- (void)closeBatterySegment:(NSDictionary *)end {
    NSDictionary *start = self.batterySegmentStart;
    self.batterySegmentStart = nil;
    if (!start) return;
    double before = Number(start[@"battery"]), after = Number(end[@"battery"]);
    double elapsed = Number(end[@"uptime"]) - Number(start[@"uptime"]);
    double drain=0;
    if (!SLBatterySegment(before,after,elapsed,&drain)) {
        if (elapsed>0) [self.batteryReasons addObject:after>before?@"Battery reading increased":@"Battery level unavailable"];
        return;
    }
    self.batterySeconds += elapsed;
    self.batteryDrain += drain;
}
- (void)restartBatterySegment:(NSDictionary *)sample {
    if (self.batteryPaused || self.batteryBackground) return;
    if ([sample[@"charging"] integerValue] == UIDeviceBatteryStateUnplugged)
        self.batterySegmentStart = sample;
    else
        [self.batteryReasons addObject:@"Device charging or power state unknown"];
}
- (void)batteryChanged:(NSNotification *)note {
    if ([note.name isEqual:UIScreenBrightnessDidChangeNotification]) {
        if(self.batterySession) {
            double brightness=UIScreen.mainScreen.brightness;
            self.minimumBatteryBrightness=MIN(self.minimumBatteryBrightness,brightness);
            self.maximumBatteryBrightness=MAX(self.maximumBatteryBrightness,brightness);
        }
        return;
    }
    if ([note.name isEqual:UIDeviceBatteryLevelDidChangeNotification]) {
        self.latestBatteryChange=NSProcessInfo.processInfo.systemUptime;
        if(self.batterySession) self.batteryLevelChanges++;
        return;
    }
    if (!self.batterySession) return;
    NSDictionary *sample = [self batterySample];
    [self closeBatterySegment:sample];
    if ([note.name isEqual:UIApplicationDidEnterBackgroundNotification]) {
        self.batteryBackground = YES;
        [self.batteryReasons addObject:@"App moved to background"];
    } else if ([note.name isEqual:UIApplicationDidBecomeActiveNotification]) {
        self.batteryBackground = NO;
    } else {
        [self.batteryReasons addObject:@"Power state changed"];
    }
    [self restartBatterySegment:sample];
}
- (void)batteryPause:(BOOL)paused {
    if (!self.batterySession || self.batteryPaused == paused) return;
    NSDictionary *sample = [self batterySample];
    [self closeBatterySegment:sample];
    self.batteryPaused = paused;
    if (paused) [self.batteryReasons addObject:@"Playback paused"];
    [self restartBatterySegment:sample];
}
- (double)bufferTolerance:(NSString *)key fallback:(double)fallback {
    NSNumber *value=[NSUserDefaults.standardUserDefaults objectForKey:key];
    return [value isKindOfClass:NSNumber.class]?MAX(0,MIN(10,value.doubleValue)):fallback;
}
- (NSURL *)rawDiagnosticsURL {
    NSURL *library = [NSFileManager.defaultManager URLsForDirectory:NSLibraryDirectory
                                                         inDomains:NSUserDomainMask].firstObject;
    return [library URLByAppendingPathComponent:@"StremioLab-BatterySessions.jsonl"];
}

- (void)appendRawDiagnostics:(NSDictionary *)entry {
    NSURL *url = [self rawDiagnosticsURL];
    if (!url) return;
    NSFileManager *files = NSFileManager.defaultManager;
    if (![files fileExistsAtPath:url.path]) {
        // Seed the archive with still-available legacy entries, oldest first.
        NSArray *recent = [NSUserDefaults.standardUserDefaults arrayForKey:@"liteBatterySessions"] ?: @[];
        NSMutableData *seed = [NSMutableData data];
        for (NSDictionary *record in recent.reverseObjectEnumerator) {
            if (![NSJSONSerialization isValidJSONObject:record]) continue;
            NSData *json = [NSJSONSerialization dataWithJSONObject:record options:0 error:NULL];
            if (json.length) { [seed appendData:json]; [seed appendBytes:"\n" length:1]; }
        }
        if (![seed writeToURL:url atomically:YES]) return;
    }
    if (![NSJSONSerialization isValidJSONObject:entry]) return;
    NSData *json = [NSJSONSerialization dataWithJSONObject:entry options:0 error:NULL];
    if (!json.length) return;
    NSMutableData *line = [json mutableCopy];
    [line appendBytes:"\n" length:1];
    NSFileHandle *handle = [NSFileHandle fileHandleForWritingToURL:url error:NULL];
    @try {
        [handle seekToEndOfFile];
        [handle writeData:line];
    } @catch (NSException *exception) {
        NSLog(@"Lab diagnostics archive write failed: %@", exception.name);
    } @finally {
        [handle closeFile];
    }
}

extern NSArray *FSLabStartupJournal(void);
- (void)batteryReport {
    [self send:@"liteBatteryReport" arguments:@[@{@"schema":@2, @"enabled":@([self batteryEnabled]),
        @"build4Comparison":@([NSUserDefaults.standardUserDefaults boolForKey:@"labBuild4Comparison"]),
        @"legacyScheduler":@([NSUserDefaults.standardUserDefaults boolForKey:@"labLegacyScheduler"]),
        @"labLegacyMKVRanges": @([NSUserDefaults.standardUserDefaults boolForKey:@"labLegacyMKVRanges"]),
        @"labNativeMKVNetwork": @([NSUserDefaults.standardUserDefaults boolForKey:@"labNativeMKVNetwork"]),
        @"labCompressedMKV": @([NSUserDefaults.standardUserDefaults boolForKey:@"labCompressedMKV"]),
        @"labRenderer": ![[NSUserDefaults.standardUserDefaults objectForKey:@"labNativePresentation"] isEqual:@NO] ? @"apple" : @"metal",
        @"labProfilingMode": [NSUserDefaults.standardUserDefaults boolForKey:@"labProfileThreads"] ? @"detail" :
            ([NSUserDefaults.standardUserDefaults boolForKey:@"labProfileLight"] ? @"light" : @"off"),
        @"version":[self batteryVersion], @"build":NSBundle.mainBundle.infoDictionary[@"CFBundleVersion"] ?: @"", @"totals":[self batteryTotals],
        @"os":UIDevice.currentDevice.systemVersion, @"device":UIDevice.currentDevice.model,
        @"earlyBufferLimit":@([self bufferTolerance:@"liteEarlyBufferLimit" fallback:2]),
        @"ongoingBufferLimit":@([self bufferTolerance:@"liteOngoingBufferLimit" fallback:1]),
        @"current":[self batterySample], @"mkvStartup":FSLabStartupJournal(), @"sessions":[NSUserDefaults.standardUserDefaults arrayForKey:@"liteBatterySessions"] ?: @[]}]];
}
- (void)batteryEvent:(NSString *)event token:(NSString *)token player:(SLPlayer *)player {
    if (![self batteryEnabled]) return;
    if ([event isEqual:@"ready"]) {
        if ([self.batteryToken isEqual:token] && self.batterySession) return;
        self.batteryToken = token;
        self.batteryPaused = NO;
        self.batteryLevelChanges = 0;
        self.batteryBackground = UIApplication.sharedApplication.applicationState == UIApplicationStateBackground;
        self.batteryReasons = [NSMutableOrderedSet orderedSet];
        self.batterySeconds = 0;
        self.batteryBridgeToWeb = 0;
        self.batteryBridgeFromWeb = 0;
        self.batteryDrain = 0;
        self.batterySession = [[self batterySample] mutableCopy];
        self.minimumBatteryBrightness=self.maximumBatteryBrightness=Number(self.batterySession[@"brightness"]);
        [self restartBatterySegment:self.batterySession];
        return;
    }
    if ([event hasPrefix:@"buffer"] && [self.batteryToken isEqual:token] && self.batterySession) {
        // Foreground stalls still consume power and remain in everyday measurements.
        return;
    }
    if ([event isEqual:@"failed"] && !self.batterySession && player) {
        NSDictionary *sample = [self batterySample];
        NSUserDefaults *defaults = NSUserDefaults.standardUserDefaults;
        NSMutableArray *history = [[defaults arrayForKey:@"liteBatterySessions"] mutableCopy] ?: [NSMutableArray array];
        NSDictionary *record = @{@"date":@(NSDate.date.timeIntervalSince1970), @"version":[self batteryVersion],
            @"start":sample, @"end":sample, @"result":event, @"eligible":@NO, @"valid":@NO,
            @"reasons":@[@"Playback failed before the first frame"], @"engine":[player batteryDiagnostics]};
        [self appendRawDiagnostics:record];
        [history insertObject:record atIndex:0];
        while (history.count > 20) [history removeLastObject];
        [defaults setObject:history forKey:@"liteBatterySessions"];
        return;
    }
    if ([event isEqual:@"progress"] || [event hasPrefix:@"seek"] || ![self.batteryToken isEqual:token] || !self.batterySession) return;
    NSDictionary *start = self.batterySession, *end = [self batterySample];
    [self closeBatterySegment:end];
    if (self.batterySeconds < 600) [self.batteryReasons addObject:@"Less than 10 unplugged playback minutes"];
    if ([event isEqual:@"failed"]) [self.batteryReasons addObject:@"Playback failed"];
    if (SLBatterySuspicious(self.batterySeconds,self.batteryDrain))
        [self.batteryReasons addObject:@"Unchanged battery reading across at least 30 minutes; retained for review"];
    double startTime=Number(start[@"uptime"]), endTime=Number(end[@"uptime"]);
    SLBatteryTotals check={0};
    BOOL eligible=SLBatteryAccumulate(&check,startTime,endTime,self.lastBatterySessionEnd,
        self.batterySeconds,self.batteryDrain,false);
    if (startTime<self.lastBatterySessionEnd) [self.batteryReasons addObject:@"Overlapping playback interval"];
    self.lastBatterySessionEnd=MAX(self.lastBatterySessionEnd,endTime);
    if (self.maximumBatteryBrightness-self.minimumBatteryBrightness > .05)
        [self.batteryReasons addObject:@"Brightness varied by more than five percentage points"];
    if (Number(start[@"thermal"])!=0 || Number(end[@"thermal"])!=0)
        [self.batteryReasons addObject:@"Thermal state was above nominal at a sample endpoint"];
    NSDictionary *engine=[player batteryDiagnostics] ?: @{};
    double earlyLimit=[self bufferTolerance:@"liteEarlyBufferLimit" fallback:2];
    double ongoingLimit=[self bufferTolerance:@"liteOngoingBufferLimit" fallback:1];
    if (!SLBatteryBufferComparable(Number(engine[@"earlyBufferSeconds"]),Number(engine[@"ongoingBufferSeconds"]),earlyLimit,ongoingLimit))
        [self.batteryReasons addObject:@"Observed buffering exceeded benchmark tolerance"];
    if (Number(engine[@"presentationStalls"]) > 0)
        [self.batteryReasons addObject:@"A sustained presentation interruption was detected"];
    if ([engine[@"manualRecovery"] boolValue])
        [self.batteryReasons addObject:@"Manual pause during a detected stall"];
    if (MAX(Number(engine[@"videoAheadMaxMs"]), Number(engine[@"audioAheadMaxMs"])) > 250)
        [self.batteryReasons addObject:@"Sampled engine clock drift exceeded 250 ms"];
    if (Number(engine[@"softwareFramesRejected"]) > 0)
        [self.batteryReasons addObject:@"A software video frame was rejected"];
    if ([engine[@"profileEnabled"] boolValue])
        [self.batteryReasons addObject:@"Developer thread profiling enabled"];
    BOOL valid = eligible && self.batteryDrain>0 && self.batteryReasons.count == 0;
    if (eligible && self.batteryDrain<=0) [self.batteryReasons addObject:@"Unchanged coarse battery reading; everyday estimate only"];
    NSString *bucketVersion = [self batteryVersion];
    if ([engine[@"configuration"] hasPrefix:@"Build 3"])
        bucketVersion = [bucketVersion stringByAppendingString:@" · legacy schedule"];
    if ([engine[@"packetQueueConfiguration"] hasPrefix:@"Build 4"])
        bucketVersion = [bucketVersion stringByAppendingString:@" · Build 4 queue"];
    if ([engine[@"renderer"] hasPrefix:@"Apple decoded"])
        bucketVersion = [bucketVersion stringByAppendingString:@" · Apple samples"];
    if ([engine[@"renderer"] isEqual:@"Apple compressed samples"])
        bucketVersion = [bucketVersion stringByAppendingString:@" · Compressed MKV"];
    if ([engine[@"profileEnabled"] boolValue])
        bucketVersion = [bucketVersion stringByAppendingString:@" · profiled"];
    NSMutableDictionary *entry = [@{@"date":@([[NSDate date] timeIntervalSince1970]),
        @"seconds":@(MAX(0, Number(end[@"uptime"]) - Number(start[@"uptime"]))),
        @"observedSeconds":@(self.batterySeconds), @"observedDrain":@(self.batteryDrain),
        @"start":start, @"end":end, @"valid":@(valid), @"eligible":@(eligible),
        @"batteryLevelChanges":@(self.batteryLevelChanges),
        @"minBrightness":@(self.minimumBatteryBrightness), @"maxBrightness":@(self.maximumBatteryBrightness),
        @"secondsSinceBatteryChange":@(self.latestBatteryChange>0?endTime-self.latestBatteryChange:-1), @"reasons":self.batteryReasons.array,
        @"version":bucketVersion,
        @"result":event, @"engine":engine,
        @"earlyBufferLimit":@(earlyLimit), @"ongoingBufferLimit":@(ongoingLimit),
        @"bridgeToWeb":@(self.batteryBridgeToWeb), @"bridgeFromWeb":@(self.batteryBridgeFromWeb)} mutableCopy];
    if (self.batterySeconds > 0) entry[@"percentPerHour"] = @(self.batteryDrain * 3600 / self.batterySeconds);
    NSUserDefaults *defaults = NSUserDefaults.standardUserDefaults;
    NSMutableDictionary *totals = [self batteryTotals];
    [self addBatteryEntry:entry toTotals:totals];
    [defaults setObject:totals forKey:@"liteBatteryTotalsV2"];
    NSMutableArray *history = [[defaults arrayForKey:@"liteBatterySessions"] mutableCopy] ?: [NSMutableArray array];
    [self appendRawDiagnostics:entry];
    [history insertObject:entry atIndex:0];
    while (history.count > 20) [history removeLastObject];
    [defaults setObject:history forKey:@"liteBatterySessions"];
    self.batterySession = nil;
    self.batteryToken = nil;
    self.batteryReasons = nil;
}
- (BOOL)isShell:(NSURL *)url {
    NSURLComponents *parts = [NSURLComponents componentsWithURL:url resolvingAgainstBaseURL:NO];
    parts.fragment = nil;
    parts.query = nil;
    return parts.URL.isFileURL && [parts.URL.path isEqual:self.shellURL.path];
}

- (void)send:(NSString *)method arguments:(NSArray *)arguments {
    if (![self isShell:self.web.URL]) return;
    NSData *data = [NSJSONSerialization dataWithJSONObject:arguments options:0 error:NULL];
    NSString *json = [[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding];
    if (!json) return;
    json = [[json stringByReplacingOccurrencesOfString:@"\u2028" withString:@"\\u2028"]
            stringByReplacingOccurrencesOfString:@"\u2029" withString:@"\\u2029"];
    NSString *script = [NSString stringWithFormat:@"window.%@ && window.%@.apply(null,%@)", method, method, json];
    if (self.batterySession) self.batteryBridgeToWeb++;
    [self.web evaluateJavaScript:script completionHandler:nil];
}

- (void)accountRequest:(NSDictionary *)payload {
    NSString *identifier = String(payload[@"id"]), *body = String(payload[@"body"]);
    NSURL *url = HTTPSURL(payload[@"url"]);
    NSString *method = String(payload[@"method"]);
    BOOL stremio = [url.host isEqual:@"api.strem.io"] && [url.path hasPrefix:@"/api/"];
    BOOL trakt = [url.host isEqual:@"api.trakt.tv"] &&
        ([url.path hasPrefix:@"/sync/"] || [url.path isEqual:@"/users/settings"] ||
         [url.path isEqual:@"/oauth/token"] || [url.path isEqual:@"/scrobble/pause"]);
    if (!identifier.length || (!stremio && !trakt) || body.length > 2000000 ||
        (trakt && ![method isEqual:@"GET"] && ![method isEqual:@"POST"])) return;
    // Lab writes are local. Keep shared accounts read-only, even if the page calls the bridge directly.
    NSSet *stremioReads = [NSSet setWithArray:@[@"/api/login", @"/api/getUser", @"/api/datastoreGet", @"/api/addonCollectionGet"]];
    if ((stremio && ![stremioReads containsObject:url.path]) ||
        (trakt && ![method isEqual:@"GET"] && ![url.path isEqual:@"/oauth/token"])) {
        [self send:@"__nativeReply" arguments:@[identifier, @403, @"", @"Shared account writes are disabled in Stremio Lab"]];
        return;
    }
    NSMutableURLRequest *request = [NSMutableURLRequest requestWithURL:url];
    request.HTTPMethod = stremio ? @"POST" : method;
    request.timeoutInterval = 20;
    [request setValue:@"application/json" forHTTPHeaderField:@"Content-Type"];
    if ([request.HTTPMethod isEqual:@"POST"]) request.HTTPBody = [body dataUsingEncoding:NSUTF8StringEncoding];
    if (trakt) {
        NSDictionary *headers = [payload[@"headers"] isKindOfClass:NSDictionary.class] ? payload[@"headers"] : @{};
        for (NSString *field in @[@"trakt-api-version", @"trakt-api-key", @"Authorization"]) {
            NSString *value = String(headers[field]);
            if (value.length && value.length <= 4096 &&
                [value rangeOfCharacterFromSet:NSCharacterSet.newlineCharacterSet].location == NSNotFound)
                [request setValue:value forHTTPHeaderField:field];
        }
    }
    [[[self accounts] dataTaskWithRequest:request completionHandler:^(NSData *data, NSURLResponse *response, NSError *error) {
        NSString *raw = data ? [[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding] : @"";
        NSInteger status = [response isKindOfClass:NSHTTPURLResponse.class] ? [(NSHTTPURLResponse *)response statusCode] : 0;
        dispatch_async(dispatch_get_main_queue(), ^{
            [self send:@"__nativeReply" arguments:@[identifier, @(status), raw ?: @"", error.localizedDescription ?: @""]];
        });
    }] resume];
}

- (void)URLSession:(NSURLSession *)session task:(NSURLSessionTask *)task willPerformHTTPRedirection:(NSHTTPURLResponse *)response
        newRequest:(NSURLRequest *)request completionHandler:(void (^)(NSURLRequest *))completionHandler {
    completionHandler(nil);
}

- (NSDictionary *)media:(NSDictionary *)payload {
    return @{@"title": String(payload[@"title"]), @"format": String(payload[@"format"]),
             @"item": String(payload[@"item"]), @"video": String(payload[@"video"]),
             @"mediaType": String(payload[@"mediaType"]), @"poster": String(payload[@"poster"]),
             @"provider": String(payload[@"provider"]), @"owner": String(payload[@"owner"]),
             @"name": String(payload[@"name"]), @"year": String(payload[@"year"]),
             @"genres": String(payload[@"genres"]), @"description": String(payload[@"description"]),
             @"segments": String(payload[@"segments"])};
}

- (void)play:(NSDictionary *)payload {
    NSString *token = String(payload[@"token"]), *identifier = String(payload[@"id"]);
    NSDictionary *offline = identifier.length ? [self.downloads completed:identifier] : nil;
    NSDictionary *media = offline ?: [self media:payload];
    NSURL *url = identifier.length ? (offline ? [self.downloads fileFor:identifier] : nil) : HTTPSURL(payload[@"url"]);
    NSString *format = media[@"format"];
    UIViewController *root = self.window.rootViewController;
    BOOL saver=!offline && [payload[@"batterySaver"] isEqual:@YES];
    BOOL eligible=[payload[@"saverEligible"] isEqual:@YES];
    if (!url || (saver && (!eligible || ![format isEqual:@"mp4"])) ||
        ([format isEqual:@"mkv"] && ![payload[@"mkv"] isEqual:@YES])) {
        if ([self.playerToken hasPrefix:@"prepare-"]) [self dismissPlayback];
        [self send:@"liteNativePlayback" arguments:@[token, @"failed", @0, @0]];
        return;
    }
    SLPlayer *preflight = [self.playerToken hasPrefix:@"prepare-"] ? self.player : nil;
    if (!preflight) {
        [self.player close];
        [self.player detach];
    }
    self.player = nil;
    self.playerToken = token;
    double offset = Number(payload[@"offset"]);
    if (offline) {
        offset = Number(offline[@"offset"]);
        [self send:@"liteNativeOffline" arguments:@[token, offline]];
    }
    __block double lastOfflineSave = offset;
    __weak App *weakSelf = self;
    SLPlayer *player = [[SLPlayer alloc] initWithURL:url format:format title:media[@"title"] offset:offset
        report:^(NSString *event, double time, double duration) {
            App *self = weakSelf;
            [self batteryEvent:event token:token player:self.player];
            if ([event hasPrefix:@"buffer"]) return;
            NSUInteger sequence = self.player.seekSequence;
            if ([self.playerToken isEqual:token] && [event isEqual:@"closed"]) [self dismissPlayback];
            BOOL ended = [event isEqual:@"ended"];
            BOOL checkpoint = ([event isEqual:@"progress"] || [event isEqual:@"seeked"]) && fabs(time - lastOfflineSave) >= 15;
            if (offline && (ended || (duration > 0 && (checkpoint || [event isEqual:@"seeked"] || [event isEqual:@"closed"])))) {
                lastOfflineSave = ended ? 0 : time;
                [self.downloads savePosition:lastOfflineSave identifier:identifier];
            }
            [self send:@"liteNativePlayback" arguments:@[token, event, @(time), @(duration), @(sequence),
                [event isEqual:@"failed"] ? ([self.player batteryDiagnostics][@"playbackFailure"] ?: @"") : @""]];
        }];
    player.collectBatteryDiagnostics = [self batteryEnabled];
    player.batterySaverAtStart=saver;
    player.localPlayback=offline!=nil;
    player.saverEligible=eligible;
    player.saverRejected=[payload[@"saverRejected"] isEqual:@YES];
    player.saverRelaxed=[payload[@"saverRelaxed"] isEqual:@YES];
    player.requestedEngine=saver?@"Battery Saver · AVPlayer":@"Automatic";
    [player reuseLoadingInterfaceFrom:preflight];
    [preflight detach];
    self.player = player;
    player.interfaceAction = ^(NSString *name, id value) {
        App *app = weakSelf;
        if (![app.playerToken isEqual:token]) return;
        if ([name isEqual:@"pause"] || [name isEqual:@"resume"]) {
            BOOL paused = [name isEqual:@"pause"];
            [app batteryPause:paused];
            [app.player setPlaybackPaused:paused];
        }
        [app send:@"liteNativeInterfaceAction" arguments:@[token,name,value ?: NSNull.null,
            @([app.player confirmedTime]), @(app.player.seekSequence)]];
    };
    [root addChildViewController:player];
    player.view.frame = root.view.bounds;
    player.view.translatesAutoresizingMaskIntoConstraints = NO;
    [root.view addSubview:player.view];
    self.web.hidden = YES;
    [player updateInterface:@{@"configuration":payload[@"configuration"] ?: @{@"title":media[@"title"] ?: @"Video"}}];
    [NSLayoutConstraint activateConstraints:@[
        [player.view.topAnchor constraintEqualToAnchor:root.view.topAnchor],
        [player.view.bottomAnchor constraintEqualToAnchor:root.view.bottomAnchor],
        [player.view.leadingAnchor constraintEqualToAnchor:root.view.leadingAnchor],
        [player.view.trailingAnchor constraintEqualToAnchor:root.view.trailingAnchor]
    ]];
    [player didMoveToParentViewController:root];
    ((SLRootController *)root).playback = player;
    [root setNeedsStatusBarAppearanceUpdate];
    [UIViewController attemptRotationToDeviceOrientation];
    [player start];
}

- (void)preparePlayback:(NSDictionary *)data {
    NSString *token = String(data[@"token"]);
    if (![token hasPrefix:@"prepare-"]) return;
    [self.player close];
    [self dismissPlayback];
    SLPlayer *player = [[SLPlayer alloc] initWithURL:nil format:@"" title:@"" offset:0
        report:^(NSString *event, double time, double duration) {}];
    self.player = player;
    self.playerToken = token;
    __weak App *weakSelf = self;
    player.interfaceAction = ^(NSString *name, id value) {
        App *app = weakSelf;
        if ([app.playerToken isEqual:token])
            [app send:@"liteNativeInterfaceAction" arguments:@[token,name,value ?: NSNull.null]];
    };
    UIViewController *root = self.window.rootViewController;
    [root addChildViewController:player];
    player.view.frame = root.view.bounds;
    player.view.autoresizingMask = UIViewAutoresizingFlexibleWidth | UIViewAutoresizingFlexibleHeight;
    [root.view addSubview:player.view];
    [player didMoveToParentViewController:root];
    ((SLRootController *)root).playback = player;
    [root setNeedsStatusBarAppearanceUpdate];
    [UIViewController attemptRotationToDeviceOrientation];
    self.web.hidden = YES;
    [player updateInterface:data];
}

- (void)dismissPlayback {
    [self.player detach];
    self.player = nil;
    self.playerToken = nil;
    self.web.hidden = NO;
    SLRootController *root = (SLRootController *)self.window.rootViewController;
    root.playback = nil;
    [root setNeedsStatusBarAppearanceUpdate];
    [UIViewController attemptRotationToDeviceOrientation];
}

- (void)dismissTrakt {
    UINavigationController *navigation = self.traktNavigation;
    self.traktWeb.navigationDelegate = nil;
    [self.traktWeb stopLoading];
    self.traktWeb = nil;
    self.traktNavigation = nil;
    [navigation dismissViewControllerAnimated:YES completion:nil];
}

- (void)cancelTrakt {
    [self dismissTrakt];
    [self send:@"liteTraktCallback" arguments:@[@""]];
}

- (void)connectTrakt:(NSURL *)url {
    if (![url.host isEqual:@"trakt.tv"] || ![url.path isEqual:@"/oauth/authorize"] ||
        self.traktNavigation || self.window.rootViewController.presentedViewController) return;
    WKWebViewConfiguration *configuration = [WKWebViewConfiguration new];
    configuration.websiteDataStore = WKWebsiteDataStore.nonPersistentDataStore;
    self.traktWeb = [[WKWebView alloc] initWithFrame:CGRectZero configuration:configuration];
    self.traktWeb.navigationDelegate = self;
    UIViewController *controller = [UIViewController new];
    controller.view = self.traktWeb;
    controller.title = @"Connect Trakt";
    controller.navigationItem.rightBarButtonItem =
        [[UIBarButtonItem alloc] initWithBarButtonSystemItem:UIBarButtonSystemItemDone
                                                     target:self action:@selector(cancelTrakt)];
    self.traktNavigation = [[UINavigationController alloc] initWithRootViewController:controller];
    self.traktNavigation.modalPresentationStyle = UIModalPresentationFullScreen;
    [self.window.rootViewController presentViewController:self.traktNavigation animated:YES completion:nil];
    [self.traktWeb loadRequest:[NSURLRequest requestWithURL:url]];
}

- (void)userContentController:(WKUserContentController *)controller didReceiveScriptMessage:(WKScriptMessage *)message {
    if (message.webView != self.web || !message.frameInfo.isMainFrame ||
        ![self isShell:self.web.URL] || ![message.body isKindOfClass:NSDictionary.class]) return;
    NSDictionary *body = message.body;
    if (self.batterySession) self.batteryBridgeFromWeb++;
    if ([message.name isEqual:@"stremioAPI"]) {
        [self accountRequest:body];
        return;
    }
    NSString *action = String(body[@"action"]);
    if ([action isEqual:@"labLegacyMKVRanges"]) {
        [NSUserDefaults.standardUserDefaults setBool:[body[@"enabled"] isEqual:@YES] forKey:@"labLegacyMKVRanges"];
        [self batteryReport];
    } else if ([action isEqual:@"labNativeMKVNetwork"]) {
        [NSUserDefaults.standardUserDefaults setBool:[body[@"enabled"] isEqual:@YES] forKey:@"labNativeMKVNetwork"];
        [self batteryReport];
    } else if ([action isEqual:@"labCompressedMKV"]) {
        [NSUserDefaults.standardUserDefaults setBool:[body[@"enabled"] isEqual:@YES] forKey:@"labCompressedMKV"];
        [self batteryReport];
    } else if ([action isEqual:@"labExperiment"]) {
        NSUserDefaults *defaults = NSUserDefaults.standardUserDefaults;
        [defaults setBool:[body[@"build4"] isEqual:@YES] forKey:@"labBuild4Comparison"];
        [defaults setBool:[body[@"legacy"] isEqual:@YES] forKey:@"labLegacyScheduler"];
        [defaults setBool:[body[@"renderer"] isEqual:@"apple"] forKey:@"labNativePresentation"];
        [defaults setBool:[body[@"profiling"] isEqual:@"detail"] forKey:@"labProfileThreads"];
        [defaults setBool:[body[@"profiling"] isEqual:@"light"] forKey:@"labProfileLight"];
        [self batteryReport];
    } else if ([action isEqual:@"batteryReport"]) {
        [self batteryReport];
    } else if ([action isEqual:@"batteryBufferLimits"]) {
        if ([body[@"early"] isKindOfClass:NSNumber.class] && [body[@"ongoing"] isKindOfClass:NSNumber.class]) {
            [NSUserDefaults.standardUserDefaults setDouble:MAX(0,MIN(10,Number(body[@"early"]))) forKey:@"liteEarlyBufferLimit"];
            [NSUserDefaults.standardUserDefaults setDouble:MAX(0,MIN(10,Number(body[@"ongoing"]))) forKey:@"liteOngoingBufferLimit"];
        }
        [self batteryReport];
    } else if ([action isEqual:@"batteryEnabled"]) {
        BOOL enabled = [body[@"enabled"] isEqual:@YES];
        [NSUserDefaults.standardUserDefaults setBool:enabled forKey:@"liteBatteryEnabled"];
        UIDevice.currentDevice.batteryMonitoringEnabled = enabled;
        self.player.collectBatteryDiagnostics = enabled;
        if (!enabled) { self.batterySession = nil; self.batteryToken = nil; self.batterySegmentStart = nil; }
        [self batteryReport];
    } else if ([action isEqual:@"labExportRaw"]) {
        NSURL *archive = [self rawDiagnosticsURL];
        UIViewController *root = self.window.rootViewController;
        if (![NSFileManager.defaultManager fileExistsAtPath:archive.path] || root.presentedViewController) return;
        UIActivityViewController *share = [[UIActivityViewController alloc] initWithActivityItems:@[archive] applicationActivities:nil];
        share.popoverPresentationController.sourceView = root.view;
        share.popoverPresentationController.sourceRect = CGRectMake(CGRectGetMidX(root.view.bounds),
            CGRectGetMidY(root.view.bounds), 1, 1);
        [root presentViewController:share animated:YES completion:nil];
    } else if ([action isEqual:@"batteryClear"]) {
        [NSFileManager.defaultManager removeItemAtURL:[self rawDiagnosticsURL] error:NULL];
        [NSUserDefaults.standardUserDefaults removeObjectForKey:@"liteBatterySessions"];
        [NSUserDefaults.standardUserDefaults removeObjectForKey:@"liteBatteryTotalsV2"];
        [self batteryReport];
    } else if ([action isEqual:@"batteryCopy"]) {
        NSString *report = String(body[@"report"]);
        if (report.length < 100000) UIPasteboard.generalPasteboard.string = report;
    } else if ([action isEqual:@"connectTrakt"]) {
        [self connectTrakt:HTTPSURL(body[@"url"])];
    } else if ([action isEqual:@"list"]) {
        [self.downloads sendSnapshot];
        [self.downloads refreshArtwork];
    } else if ([action isEqual:@"metadata"]) {
        [self.downloads updateMetadata:[self media:body] identifier:String(body[@"id"])];
    }
    else if ([action isEqual:@"preparePlayback"]) [self preparePlayback:body];
    else if ([action isEqual:@"play"]) [self play:body];
    else if ([action isEqual:@"interface"]) {
        if ([self.playerToken isEqual:String(body[@"token"])]) [self.player updateInterface:body];
    } else if ([action isEqual:@"dismissPlayback"]) {
        if ([self.playerToken isEqual:String(body[@"token"])]) {
            SLPlayer *player = self.player;
            [player close];
            if ([self.playerToken isEqual:String(body[@"token"])]) [self dismissPlayback];
        }
    } else if ([action isEqual:@"control"]) {
        if (![self.playerToken isEqual:String(body[@"token"])]) return;
        NSString *command = String(body[@"command"]);
        if ([command isEqual:@"close"]) {
            SLPlayer *player = self.player;
            [player close];
            if ([self.playerToken isEqual:String(body[@"token"])]) [self dismissPlayback];
        }
        else if ([command isEqual:@"finish"]) [self.player finish:@"ended"];
        else if ([command isEqual:@"pause"]) { [self batteryPause:YES]; [self.player setPlaybackPaused:YES]; }
        else if ([command isEqual:@"resume"]) { [self batteryPause:NO]; [self.player setPlaybackPaused:NO]; }
        else if ([command isEqual:@"embeddedSubtitles"]) {
            [self send:@"liteNativeEmbeddedSubtitles" arguments:@[self.playerToken, [self.player embeddedSubtitleTracks] ?: @[]]];
        } else if ([command isEqual:@"selectEmbeddedSubtitle"] && [body[@"track"] isKindOfClass:NSNumber.class]) {
            [self.player selectEmbeddedSubtitle:[body[@"track"] integerValue]];
        } else if ([command isEqual:@"audioTracks"] || [command isEqual:@"selectAudioTrack"]) {
            if ([command isEqual:@"selectAudioTrack"] && [body[@"track"] isKindOfClass:NSNumber.class])
                [self.player selectAudioTrack:[body[@"track"] integerValue]];
            NSString *token = self.playerToken;
            [self.player loadAudioTracks:^(NSArray<NSDictionary *> *tracks) {
                if ([self.playerToken isEqual:token])
                    [self send:@"liteNativeAudioTracks" arguments:@[token, tracks]];
            }];
        } else if ([command isEqual:@"sampleAudio"]) {
            NSString *token = self.playerToken;
            NSString *request = String(body[@"request"]);
            [self.player sampleAudio:^(double start, NSArray<NSNumber *> *levels) {
                if (![self.playerToken isEqual:token]) return;
                [self send:@"liteNativeAudioSample" arguments:@[request, @(isfinite(start) ? start : 0), levels]];
            }];
        } else if ([command isEqual:@"cancelAudioSample"]) [self.player cancelAudioSample];
        else if ([command isEqual:@"seek"]) [self.player seekTo:Number(body[@"time"]) sequence:[body[@"sequence"] unsignedIntegerValue]];
    }
    else if ([action isEqual:@"add"]) {
        NSDictionary *media = [self media:body];
        NSURL *url = HTTPSURL(body[@"url"]);
        if (url && ([media[@"format"] isEqual:@"mp4"] ||
            ([media[@"format"] isEqual:@"mkv"] && [body[@"mkv"] isEqual:@YES])))
            [self.downloads add:media URL:url];
    } else {
        [self.downloads action:action identifier:String(body[@"id"])];
    }
}

- (void)webView:(WKWebView *)webView decidePolicyForNavigationAction:(WKNavigationAction *)navigation
        decisionHandler:(void (^)(WKNavigationActionPolicy))decisionHandler {
    NSURL *url = navigation.request.URL;
    if (webView == self.traktWeb) {
        NSURL *secure = HTTPSURL(url.absoluteString);
        BOOL callback = [secure.host isEqual:@"piyushsolanki3000-debug.github.io"] &&
            [secure.path isEqual:@"/stremio-web/lite/index.html"] && navigation.targetFrame.isMainFrame;
        if (callback) {
            decisionHandler(WKNavigationActionPolicyCancel);
            [self dismissTrakt];
            [self send:@"liteTraktCallback" arguments:@[secure.query ?: @""]];
            return;
        }
        BOOL trakt = [secure.host isEqual:@"trakt.tv"] || [secure.host isEqual:@"www.trakt.tv"];
        decisionHandler(trakt ? WKNavigationActionPolicyAllow : WKNavigationActionPolicyCancel);
        return;
    }
    if ([self isShell:url] && navigation.targetFrame.isMainFrame) {
        decisionHandler(WKNavigationActionPolicyAllow);
        return;
    }
    if (navigation.targetFrame && !navigation.targetFrame.isMainFrame) {
        NSURL *secure = HTTPSURL(url.absoluteString);
        BOOL trailer = [secure.host isEqual:@"piyushsolanki3000-debug.github.io"] &&
            [secure.path isEqual:@"/stremio-web/lite/trailer.html"];
        BOOL embed = ([secure.host isEqual:@"www.youtube-nocookie.com"] ||
                      [secure.host isEqual:@"www.youtube.com"]) && [secure.path hasPrefix:@"/embed/"];
        if (trailer || embed) {
            decisionHandler(WKNavigationActionPolicyAllow);
            return;
        }
    }
    decisionHandler(WKNavigationActionPolicyCancel);
    if (navigation.navigationType == WKNavigationTypeLinkActivated && HTTPSURL(url.absoluteString))
        [UIApplication.sharedApplication openURL:url options:@{} completionHandler:nil];
}

- (BOOL)application:(UIApplication *)application didFinishLaunchingWithOptions:(NSDictionary *)options {
    pthread_setname_np("lab.ui");
    UIDevice.currentDevice.batteryMonitoringEnabled = [self batteryEnabled];
    for (NSString *name in @[UIDeviceBatteryStateDidChangeNotification, UIDeviceBatteryLevelDidChangeNotification, UIScreenBrightnessDidChangeNotification, UIApplicationDidEnterBackgroundNotification, UIApplicationDidBecomeActiveNotification])
        [NSNotificationCenter.defaultCenter addObserver:self selector:@selector(batteryChanged:) name:name object:nil];
    NSBundle *bundle = NSBundle.mainBundle;
    self.shellURL = [bundle URLForResource:@"index" withExtension:@"html" subdirectory:@"Lite"];
    self.accounts = [NSURLSession sessionWithConfiguration:NSURLSessionConfiguration.ephemeralSessionConfiguration delegate:self delegateQueue:nil];
    self.downloads = [SLDownloads new];
    __weak App *weakSelf = self;
    self.downloads.changed = ^(NSArray *items) { [weakSelf send:@"liteNativeDownloads" arguments:@[items]]; };

    self.window = [[UIWindow alloc] initWithFrame:UIScreen.mainScreen.bounds];
    SLRootController *root = [SLRootController new];
    root.view.backgroundColor = UIColor.blackColor;
    WKWebViewConfiguration *config = [WKWebViewConfiguration new];
    config.allowsInlineMediaPlayback = YES;
    for (NSString *name in @[@"stremioAPI", @"stremioMedia"])
        [config.userContentController addScriptMessageHandler:self name:name];
    NSURL *overlay = [bundle URLForResource:@"library-overlay" withExtension:@"js"];
    NSString *isolation = [NSString stringWithContentsOfURL:overlay encoding:NSUTF8StringEncoding error:NULL];
    if (isolation.length) [config.userContentController addUserScript:[[WKUserScript alloc]
        initWithSource:isolation injectionTime:WKUserScriptInjectionTimeAtDocumentStart forMainFrameOnly:YES]];
    NSURL *bridge = [bundle URLForResource:@"account-bridge" withExtension:@"js"];
    NSString *source = [NSString stringWithContentsOfURL:bridge encoding:NSUTF8StringEncoding error:NULL];
    [config.userContentController addUserScript:[[WKUserScript alloc] initWithSource:@"window.liteNativeUIKit = true;"
        injectionTime:WKUserScriptInjectionTimeAtDocumentStart forMainFrameOnly:YES]];
    [config.userContentController addUserScript:[[WKUserScript alloc] initWithSource:source
        injectionTime:WKUserScriptInjectionTimeAtDocumentStart forMainFrameOnly:YES]];

    self.web = [[WKWebView alloc] initWithFrame:CGRectZero configuration:config];
    self.web.navigationDelegate = self;
    self.web.translatesAutoresizingMaskIntoConstraints = NO;
    self.web.backgroundColor = UIColor.clearColor;
    self.web.scrollView.backgroundColor = UIColor.clearColor;
    self.web.opaque = NO;
    [root.view addSubview:self.web];
    UILayoutGuide *safe = root.view.safeAreaLayoutGuide;
    [NSLayoutConstraint activateConstraints:@[
        [self.web.topAnchor constraintEqualToAnchor:safe.topAnchor],
        [self.web.bottomAnchor constraintEqualToAnchor:safe.bottomAnchor],
        [self.web.leadingAnchor constraintEqualToAnchor:safe.leadingAnchor],
        [self.web.trailingAnchor constraintEqualToAnchor:safe.trailingAnchor]
    ]];
    self.window.rootViewController = root;
    [self.window makeKeyAndVisible];
    [self.web loadFileURL:self.shellURL allowingReadAccessToURL:[self.shellURL URLByDeletingLastPathComponent]];
    return YES;
}
@end

int main(int argc, char **argv) {
    @autoreleasepool {
        return UIApplicationMain(argc, argv, nil, NSStringFromClass(App.class));
    }
}
