#import "PITransfer.h"
#include <stdlib.h>

id LegacyPITransfer(NSString *, NSDictionary *);
static NSMutableDictionary *Store;
static NSString *FailOn;
static id Addons(NSString *action, id value, NSString **error) {
    NSString *key=[action substringToIndex:action.length-3];
    if ([action hasSuffix:@"Get"]) return Store[key] ?: ([key isEqual:@"addons"] ? @[] : @{});
    if ([key isEqual:FailOn]) { *error=@"Fixture write failure."; return nil; }
    Store[key]=value;
    return @YES;
}
#include "PITransferStore.inc"

static void Check(BOOL condition) {
    if (!condition) abort();
}
int main(void) {
    @autoreleasepool {
        NSString *password = @"fixture only 🔒 passphrase";
        NSDictionary *data = @{@"addons":@[@{@"url":@"https://fixture.example/manifest.json"}],@"version":@1};
        NSDictionary *request = @{@"password":password,@"payload":data};
        NSDictionary *file = LegacyPITransfer(@"transferEncrypt",request);
        NSDictionary *another = PITransfer(@"transferEncrypt",request);
        Check(file && another && ![file isEqual:another]);
        Check([PITransfer(@"transferDecrypt",@{@"password":password,@"payload":file}) isEqual:data]);
        Check(!PITransfer(@"transferDecrypt",@{@"password":@"incorrect test password",@"payload":file}));
        NSMutableData *raw = [[[NSData alloc] initWithBase64EncodedString:file[@"data"] options:0] mutableCopy];
        ((uint8_t *)raw.mutableBytes)[33] ^= 1;
        NSDictionary *damaged=@{@"format":file[@"format"],@"data":[raw base64EncodedStringWithOptions:0]};
        Check(!PITransfer(@"transferDecrypt",@{@"password":password,@"payload":damaged}));
        Check(!PITransfer(@"transferDecrypt",@{@"password":password,@"payload":@{@"format":file[@"format"],@"data":@"Ag=="}}));
        Store=[@{@"sync":@{@"refresh":@"fixture-live-session"}} mutableCopy];
        NSString *error=nil;
        NSDictionary *patch=@{@"addons":@{@"old":@[],@"next":@[@{@"name":@"Fixture"}]},
                              @"tmdb":@{@"old":@{},@"next":@{@"key":@"fixture"}}};
        FailOn=@"tmdb";
        Check(!ApplyTransfer(patch,&error));
        Check([Store[@"addons"] isEqual:@[]]);
        Check([Store[@"sync"][@"refresh"] isEqual:@"fixture-live-session"]);
        error=nil;FailOn=nil;
        Check([ApplyTransfer(patch,&error)[@"tmdb"] isEqual:@{@"key":@"fixture"}]);
        error=nil;
        Check(!ApplyTransfer(patch,&error));
        error=nil;
        Check(!ApplyTransfer(@{@"sync":@{@"old":Store[@"sync"],@"next":@{}}},&error));
        puts("Authenticated configuration round trip, randomization, wrong password and tampering passed.");
    }
    return 0;
}
