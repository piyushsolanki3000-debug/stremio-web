#import <Foundation/Foundation.h>
#import "PIStore.h"

static void check(BOOL condition, NSString *message) {
    if (!condition) {
        fprintf(stderr, "%s\n", message.UTF8String);
        exit(1);
    }
}

static void call(NSString *action, id value, void (^completion)(id, NSString *)) {
    PIDataRequest(@{@"action":action, @"value":value ?: NSNull.null}, completion);
}

int main(void) {
    @autoreleasepool {
        NSDictionary *original = @{
            @"_id":@"tt09721", @"type":@"series", @"_mtime":@"2025-01-01T00:00:00.000Z",
            @"state":@{@"video_id":@"tt09721:6:8", @"timeOffset":@4567, @"lastWatched":@"2024-06-06T00:00:00.000Z"}
        };
        NSMutableDictionary *after = [original mutableCopy];
        after[@"state"] = @{@"video_id":@"tt09721:6:8", @"timeOffset":@4567,
                           @"lastWatched":@"2024-06-06T00:00:00.000Z", @"watched":@"fixture-bitmap"};
        after[@"piInferredEpisodes"] = @{@"tt09721:1:1":@YES};
        NSDictionary *patch = @{@"expected":original, @"row":after};
        call(@"libraryPut", @[original], ^(id result, NSString *error) {
            check(!error.length, error);
            call(@"libraryReconcile", patch, ^(id result, NSString *error) {
                check(!error.length, error);
                call(@"libraryReconcile", patch, ^(id result, NSString *error) {
                    check(error.length>0, @"A stale preview overwrote the reconciled record");
                    call(@"libraryGet", nil, ^(id rows, NSString *error) {
                        check(!error.length && [rows containsObject:after], @"Reconciliation did not persist");
                        call(@"libraryUndoReconcile", nil, ^(id result, NSString *error) {
                            check(!error.length, error);
                            call(@"libraryGet", nil, ^(id rows, NSString *error) {
                                NSDictionary *record = [rows firstObject];
                                check(!error.length && [record[@"state"] isEqual:original[@"state"]] &&
                                    !record[@"piInferredEpisodes"], @"Undo changed resume or viewing timestamps");
                                call(@"pendingGet", nil, ^(id pending, NSString *error) {
                                    check(!error.length && pending[@"tt09721"], @"Undo did not enqueue the record");
                                    puts("Native reconciliation journal, stale-write rejection and queued undo passed.");
                                    exit(0);
                                });
                            });
                        });
                    });
                });
            });
        });
        dispatch_main();
    }
}
