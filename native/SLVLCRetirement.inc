// libvlc stop is asynchronous. Keep its player/library alive until Stopped;
// releasing an active player can assert inside the framework destructor.
@interface MSVLCRetirement : NSObject <VLCMediaPlayerDelegate>
@property(nonatomic,strong) VLCMediaPlayer *player;
@property(nonatomic,strong) NSTimer *deadline;
@property(nonatomic,copy) void (^completion)(BOOL);
@property(nonatomic) BOOL stopReturned;
@property(nonatomic) NSUInteger diagnosticStage, callbackCount;
@property(nonatomic) NSInteger lastObservedState;
@property(nonatomic) BOOL deadlineExpired;
+ (NSUInteger)pendingCount;
+ (NSDictionary *)diagnosticSnapshot;
+ (void)retire:(VLCMediaPlayer *)player completion:(void (^)(BOOL stopped))completion;
@end
@implementation MSVLCRetirement
static NSDictionary *MSVLCLastRetirementDiagnostic;
+ (NSMutableSet *)retirements { static NSMutableSet *items; static dispatch_once_t once; dispatch_once(&once,^{items=[NSMutableSet set];}); return items; }
+ (NSUInteger)pendingCount { return self.retirements.count; }
// Main-thread-only, numeric diagnostics. Stages: 1 waiting for Stopped,
// 2 player release in progress, 4 library release in progress, 3 released.
// No media or connection data.
+ (NSDictionary *)diagnosticSnapshot {
    NSUInteger waiting=0, releasing=0;
    for(MSVLCRetirement *retirement in self.retirements) { if(retirement.diagnosticStage==1)waiting++; if(retirement.diagnosticStage==2 || retirement.diagnosticStage==4)releasing++; }
    NSMutableDictionary *snapshot=[(MSVLCLastRetirementDiagnostic ?: @{@"stage":@0,@"callbackCount":@0,@"lastObservedState":@(-1),@"deadlineExpired":@NO}) mutableCopy];
    snapshot[@"pendingCount"]=@(self.pendingCount); snapshot[@"waitingStoppedCount"]=@(waiting); snapshot[@"releasingCount"]=@(releasing);
    return snapshot;
}
- (void)recordDiagnosticStage:(NSUInteger)stage {
    self.diagnosticStage=stage;
    MSVLCLastRetirementDiagnostic=@{@"stage":@(stage),@"callbackCount":@(self.callbackCount),@"lastObservedState":@(self.lastObservedState),@"deadlineExpired":@(self.deadlineExpired)};
}
+ (void)retire:(VLCMediaPlayer *)player completion:(void (^)(BOOL))completion {
    MSVLCRetirement *retirement=[self new]; retirement.player=player; retirement.completion=completion; [self.retirements addObject:retirement];
    retirement.lastObservedState=-1; [retirement recordDiagnosticStage:1];
    player.delegate=retirement; player.drawable=nil; [player stop]; retirement.stopReturned=YES;
    __weak MSVLCRetirement *weakRetirement=retirement;
    retirement.deadline=[NSTimer scheduledTimerWithTimeInterval:8 repeats:NO block:^(NSTimer *timer) {
        MSVLCRetirement *retirement=weakRetirement; if(!retirement)return; retirement.deadline=nil; retirement.deadlineExpired=YES; [retirement recordDiagnosticStage:retirement.diagnosticStage];
        if(retirement.completion) retirement.completion(NO);
        // A late Stopped event still releases it. Do not repeatedly poll or
        // destroy a live decoder merely because the wait deadline expired.
    }];
}
- (void)mediaPlayerStateChanged:(NSNotification *)notification {
    if(notification.object!=self.player)return;
    // VLCKit sets cached state immediately before this delegate call. Capture
    // this event now: another queued event can change the cache before our
    // next main turn, which is still needed to let VLC's UIKit work finish.
    VLCMediaPlayerState observedState=self.player.state;
    dispatch_async(dispatch_get_main_queue(),^{
        if(!self.player)return;
        self.callbackCount++; self.lastObservedState=observedState; [self recordDiagnosticStage:self.diagnosticStage];
        if(self.stopReturned && observedState==VLCMediaPlayerStateStopped)[self finish];
    });
}
- (void)finish {
    if(!self.player)return;
    [self recordDiagnosticStage:2];
    self.player.delegate=nil; self.player.drawable=nil;
    // Stopped is published before libVLC's asynchronous input-close worker has
    // necessarily finished. Its final release joins that worker; keep that
    // potentially blocking destruction off the UIKit thread.
    __block VLCLibrary *retiringLibrary=self.player.libraryInstance;
    __block VLCMediaPlayer *retiringPlayer=self.player; self.player=nil;
    dispatch_async(dispatch_get_global_queue(QOS_CLASS_UTILITY,0),^{
        retiringPlayer=nil;
        dispatch_async(dispatch_get_main_queue(),^{ [self recordDiagnosticStage:4]; });
        retiringLibrary=nil;
        dispatch_async(dispatch_get_main_queue(),^{
            [self recordDiagnosticStage:3];
            [self.deadline invalidate]; self.deadline=nil;
            void (^completion)(BOOL)=self.completion; self.completion=nil;
            [[self.class retirements] removeObject:self]; if(completion)completion(YES);
        });
    });
}
@end

