// Runs on the existing serial PI storage queue. Compare the reviewed values before writing.
static id ApplyTransfer(id value, NSString **error) {
    if (![value isKindOfClass:NSDictionary.class]) { *error=@"Invalid storage request."; return nil; }
    NSDictionary *changes=value;
    NSArray *allowed=@[@"addons",@"subtitle",@"tmdb",@"sync"];
    NSMutableArray *written=[NSMutableArray array];
    NSMutableDictionary *verified=[NSMutableDictionary dictionary];
    for (NSString *key in changes) {
        NSDictionary *change=changes[key];
        if (![allowed containsObject:key] || ![change isKindOfClass:NSDictionary.class] ||
            !change[@"old"] || !change[@"next"]) {
            *error=@"Invalid storage request."; return nil;
        }
        id current=Addons([key stringByAppendingString:@"Get"],nil,error);
        if (!current || ![current isEqual:change[@"old"]]) {
            if (!*error) *error=@"Settings changed while the preview was open. Reopen the transfer file.";
            return nil;
        }
        if ([key isEqual:@"sync"] && [current count]) {
            *error=@"An existing cloud connection is protected."; return nil;
        }
    }
    for (NSString *key in allowed) {
        NSDictionary *change=changes[key];
        if (!change) continue;
        NSString *put=[key stringByAppendingString:@"Put"];
        if (!Addons(put,change[@"next"],error)) break;
        [written addObject:key];
        id saved=Addons([key stringByAppendingString:@"Get"],nil,error);
        if (![saved isEqual:change[@"next"]]) {
            if (!*error) *error=@"Secure settings could not be verified.";
            break;
        }
        verified[key]=saved;
    }
    if (!*error && verified.count==changes.count) return verified;
    BOOL restored=YES;
    for (NSString *key in [written reverseObjectEnumerator]) {
        NSString *failure=nil;
        id before=changes[key][@"old"];
        if (!Addons([key stringByAppendingString:@"Put"],before,&failure) ||
            ![Addons([key stringByAppendingString:@"Get"],nil,&failure) isEqual:before]) restored=NO;
    }
    *error=restored?@"Could not save secure configuration. Previous service settings were restored.":
        @"Could not verify rollback. Review the service settings before retrying.";
    return nil;
}
