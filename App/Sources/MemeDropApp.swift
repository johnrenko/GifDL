import SwiftUI

@main
struct MemeDropApp: App {
    @Environment(\.scenePhase) private var scenePhase
    @StateObject private var viewModel = LibraryViewModel.live()

    #if DEBUG
    init() {
        // A development install can provision the shared resolver without embedding its key.
        let file = FileManager.default.temporaryDirectory.appendingPathComponent("gifdl-worker.json")
        guard let data = try? Data(contentsOf: file) else { return }
        defer { try? FileManager.default.removeItem(at: file) }
        guard let key = (try? JSONDecoder().decode([String: String].self, from: data))?["API_KEY"],
              !key.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return }
        AppConfiguration.saveWorkerKey(key)
        AppConfiguration.useWorker = true
    }
    #endif

    var body: some Scene {
        WindowGroup {
            NavigationStack {
                LibraryView(viewModel: viewModel)
            }
            .task {
                await viewModel.refresh()
            }
            .task(id: scenePhase) {
                guard scenePhase == .active else { return }
                while !Task.isCancelled {
                    try? await Task.sleep(for: .seconds(1.5))
                    await viewModel.refresh(suppressLogging: true)
                }
            }
            .onChange(of: scenePhase) { _, newPhase in
                guard newPhase == .active else { return }
                Task {
                    await viewModel.refresh()
                }
            }
        }
    }
}
