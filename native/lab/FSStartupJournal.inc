// Compiled into the Lab's patched FSPlayer framework.
static NSURL *FSLabStartupJournalURL(void) {
    NSURL *library = [NSFileManager.defaultManager URLsForDirectory:NSLibraryDirectory
                                                         inDomains:NSUserDomainMask].firstObject;
    return [library URLByAppendingPathComponent:@"StremioLab-MKV-startup.plist"];
}

__attribute__((visibility("default"))) NSArray *FSLabStartupJournal(void) {
    @synchronized (FSMetalView.class) {
        return [NSArray arrayWithContentsOfURL:FSLabStartupJournalURL()] ?: @[];
    }
}

__attribute__((visibility("default"))) void FSLabStartupStage(NSString *stage, NSString *detail) {
    @synchronized (FSMetalView.class) {
        NSURL *url = FSLabStartupJournalURL();
        NSMutableArray *attempts = [[NSArray arrayWithContentsOfURL:url] mutableCopy] ?: [NSMutableArray array];
        NSMutableArray *attempt;
        if ([stage isEqual:@"attempt"] || !attempts.count) {
            attempt = [NSMutableArray array];
            [attempts addObject:attempt];
        } else {
            attempt = [attempts.lastObject mutableCopy];
            attempts[attempts.count - 1] = attempt;
        }
        if (attempt.count >= 20) return;
        [attempt addObject:@{@"stage":stage, @"detail":detail ?: @"", @"time":@(NSDate.date.timeIntervalSince1970)}];
        if (attempts.count > 5) [attempts removeObjectAtIndex:0];
        [attempts writeToURL:url atomically:YES];
    }
}
