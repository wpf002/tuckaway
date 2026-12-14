import SwiftUI
import Capacitor

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        TuckawayViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}

class TuckawayViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(CloudSavePlugin())
    }
}

/// Keeps stars and stickers in iCloud key-value storage so they follow the family across devices.
/// The web layer (src/cloud.ts) owns the merge; this side only reads and writes one JSON string.
@objc(CloudSavePlugin)
public class CloudSavePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "CloudSavePlugin"
    public let jsName = "CloudSave"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "read", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "write", returnType: CAPPluginReturnPromise),
    ]

    private static let progressKey = "progress"
    private let store = NSUbiquitousKeyValueStore.default

    @objc func read(_ call: CAPPluginCall) {
        store.synchronize()
        call.resolve(["value": store.string(forKey: Self.progressKey) ?? ""])
    }

    @objc func write(_ call: CAPPluginCall) {
        guard let value = call.getString("value") else {
            call.reject("Missing value")
            return
        }
        store.set(value, forKey: Self.progressKey)
        store.synchronize()
        call.resolve()
    }
}
