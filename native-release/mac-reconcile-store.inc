            else if ([action isEqual:@"libraryReconcile"] || [action isEqual:@"libraryUndoReconcile"]) {
                BOOL undo = [action isEqual:@"libraryUndoReconcile"];
                NSURL *directory = [NSFileManager.defaultManager URLForDirectory:NSApplicationSupportDirectory
                    inDomain:NSUserDomainMask appropriateForURL:nil create:YES error:NULL];
                directory = [directory URLByAppendingPathComponent:NSBundle.mainBundle.bundleIdentifier isDirectory:YES];
                NSURL *journal = [directory URLByAppendingPathComponent:@"LastEpisodeReconciliation.json"];
                NSData *oldJournal = [NSData dataWithContentsOfURL:journal];
                NSDictionary *payload = undo ? ReadJSON(oldJournal) : message[@"value"];
                id expectedValue = [payload isKindOfClass:NSDictionary.class] ? payload[undo ? @"row" : @"expected"] : nil;
                id replacementValue = [payload isKindOfClass:NSDictionary.class] ? payload[undo ? @"expected" : @"row"] : nil;
                NSDictionary *expected = [expectedValue isKindOfClass:NSDictionary.class] ? expectedValue : nil;
                NSDictionary *replacement = [replacementValue isKindOfClass:NSDictionary.class] ? replacementValue : nil;
                NSArray *current = Library(db);
                if (expected && replacement && [expected[@"_id"] isEqual:replacement[@"_id"]] &&
                    [expected[@"type"] isEqual:@"series"] && [replacement[@"type"] isEqual:@"series"] && [current containsObject:expected]) {
                    if (undo) {
                        NSMutableDictionary *restored = [replacement mutableCopy];
                        NSDateFormatter *format = [NSDateFormatter new];
                        format.locale = [NSLocale localeWithLocaleIdentifier:@"en_US_POSIX"];
                        format.timeZone = [NSTimeZone timeZoneForSecondsFromGMT:0];
                        format.dateFormat = @"yyyy-MM-dd'T'HH:mm:ss.SSS'Z'";
                        restored[@"_mtime"] = [format stringFromDate:[NSDate date]];
                        NSDictionary *undoJournal = @{@"expected":expected,@"row":restored};
                        if ([JSONData(undoJournal) writeToURL:journal options:NSDataWritingAtomic error:NULL] &&
                            WriteLibrary(db,@[restored],NO,YES)) result=@YES;
                        else if (oldJournal) [oldJournal writeToURL:journal options:NSDataWritingAtomic error:NULL];
                    } else {
                        NSDictionary *backup = @{@"expected":expected,@"row":replacement};
                        NSData *data = JSONData(backup);
                        NSURL *archive = [directory URLByAppendingPathComponent:
                            [NSString stringWithFormat:@"EpisodeReconciliation-%@.json", NSUUID.UUID.UUIDString]];
                        if ([data writeToURL:archive options:NSDataWritingAtomic error:NULL] &&
                            [data writeToURL:journal options:NSDataWritingAtomic error:NULL] &&
                            WriteLibrary(db,@[replacement],NO,YES)) result=@YES;
                        else {
                            if (oldJournal) [oldJournal writeToURL:journal options:NSDataWritingAtomic error:NULL];
                            else [NSFileManager.defaultManager removeItemAtURL:journal error:NULL];
                        }
                    }
                }
                if (!result) error = @"The series changed after preview, no recovery record was available, or the journal could not be saved. Review the series and retry.";
            }
