- (void)applicationDidBecomeActive:(NSNotification *)notification {
    if (!self.web.hidden) [self send:@"piMacForeground" arguments:@[]];
}
- (void)webView:(WKWebView *)webView runOpenPanelWithParameters:(WKOpenPanelParameters *)parameters
    initiatedByFrame:(WKFrameInfo *)frame completionHandler:(void (^)(NSArray<NSURL *> *))completionHandler {
    if (webView!=self.web || !frame.isMainFrame || ![self isShell:self.web.URL] || self.window.attachedSheet) {
        completionHandler(nil);return;
    }
    NSOpenPanel *panel=NSOpenPanel.openPanel;
    panel.canChooseDirectories=NO;
    panel.allowsMultipleSelection=NO;
    [panel beginSheetModalForWindow:self.window completionHandler:^(NSModalResponse response) {
        completionHandler(response==NSModalResponseOK?panel.URLs:nil);
    }];
}
- (void)webView:(WKWebView *)webView runJavaScriptConfirmPanelWithMessage:(NSString *)message
    initiatedByFrame:(WKFrameInfo *)frame completionHandler:(void (^)(BOOL))completionHandler {
    if (webView!=self.web || !frame.isMainFrame || ![self isShell:self.web.URL] || self.window.attachedSheet) {
        completionHandler(NO);return;
    }
    NSAlert *alert=[NSAlert new];
    alert.messageText=message;
    [alert addButtonWithTitle:@"Continue"];
    [alert addButtonWithTitle:@"Cancel"];
    [alert beginSheetModalForWindow:self.window completionHandler:^(NSModalResponse response) {
        completionHandler(response==NSAlertFirstButtonReturn);
    }];
}
- (void)webView:(WKWebView *)webView runJavaScriptAlertPanelWithMessage:(NSString *)message
    initiatedByFrame:(WKFrameInfo *)frame completionHandler:(void (^)(void))completionHandler {
    if (webView!=self.web || !frame.isMainFrame || ![self isShell:self.web.URL] || self.window.attachedSheet) {
        completionHandler();return;
    }
    NSAlert *alert=[NSAlert new];
    alert.messageText=message;
    [alert addButtonWithTitle:@"OK"];
    [alert beginSheetModalForWindow:self.window completionHandler:^(NSModalResponse response) {
        completionHandler();
    }];
}
