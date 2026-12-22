#import "PITransfer.h"
#include <stdlib.h>

static void Check(BOOL condition) {
    if (!condition) abort();
}
int main(void) {
    @autoreleasepool {
        NSString *password = @"fixture only 🔒 passphrase";
        NSDictionary *data = @{@"addons":@[@{@"url":@"https://fixture.example/manifest.json"}],@"version":@1};
        NSDictionary *request = @{@"password":password,@"payload":data};
        NSDictionary *file = PITransfer(@"transferEncrypt",request);
        NSDictionary *another = PITransfer(@"transferEncrypt",request);
        Check(file && another && ![file isEqual:another]);
        Check([PITransfer(@"transferDecrypt",@{@"password":password,@"payload":file}) isEqual:data]);
        Check(!PITransfer(@"transferDecrypt",@{@"password":@"incorrect test password",@"payload":file}));
        NSMutableData *raw = [[[NSData alloc] initWithBase64EncodedString:file[@"data"] options:0] mutableCopy];
        ((uint8_t *)raw.mutableBytes)[33] ^= 1;
        NSDictionary *damaged=@{@"format":file[@"format"],@"data":[raw base64EncodedStringWithOptions:0]};
        Check(!PITransfer(@"transferDecrypt",@{@"password":password,@"payload":damaged}));
        Check(!PITransfer(@"transferDecrypt",@{@"password":password,@"payload":@{@"format":file[@"format"],@"data":@"Ag=="}}));
        puts("Authenticated configuration round trip, randomization, wrong password and tampering passed.");
    }
    return 0;
}
