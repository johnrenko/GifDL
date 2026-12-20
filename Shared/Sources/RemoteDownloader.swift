import Foundation

protocol RemoteDownloading {
    func download(from url: URL) async throws -> URL
}

enum MediaDownloadError: LocalizedError {
    case unavailable

    var errorDescription: String? { "The media link expired or did not return a media file." }
}

struct RemoteDownloader: RemoteDownloading {
    func download(from url: URL) async throws -> URL {
        let request = FetchServiceRequestFactory.downloadRequest(url: url)
        let (tempURL, response) = try await URLSession.shared.download(for: request)
        do {
            let file = try FileHandle(forReadingFrom: tempURL)
            defer { try? file.close() }
            let prefix = try file.read(upToCount: 512) ?? Data()
            guard Self.accepts(response, prefix: prefix) else { throw MediaDownloadError.unavailable }
            return tempURL
        } catch {
            try? FileManager.default.removeItem(at: tempURL)
            throw error
        }
    }

    static func accepts(_ response: URLResponse, prefix: Data) -> Bool {
        guard let http = response as? HTTPURLResponse, http.statusCode == 200,
              !prefix.isEmpty else { return false }
        let mime = http.mimeType?.lowercased() ?? "application/octet-stream"
        guard mime.hasPrefix("image/") || mime.hasPrefix("video/") || mime == "application/octet-stream"
        else { return false }
        return prefix.starts(with: [0xff, 0xd8, 0xff])
            || prefix.starts(with: [0x89, 0x50, 0x4e, 0x47])
            || prefix.starts(with: "GIF8".utf8)
            || prefix.starts(with: [0x1a, 0x45, 0xdf, 0xa3])
            || prefix.dropFirst(8).starts(with: "WEBP".utf8)
            || ["ftyp", "moov", "mdat", "wide", "free"].contains(String(decoding: prefix.dropFirst(4).prefix(4), as: UTF8.self))
    }
}
