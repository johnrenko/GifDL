import Foundation

struct FetchResolutionResponse: Codable, Equatable {
    var status: String
    var mediaURL: String?
    var filename: String?
    var mimeType: String?
    var jobID: String?
    var errorMessage: String?
}

protocol FetchServicing {
    func submit(url: URL) async throws -> FetchResolutionResponse
    func poll(jobID: String) async throws -> FetchResolutionResponse
}

struct FetchService: FetchServicing {
    let baseURL: URL
    let session: URLSession

    func submit(url: URL) async throws -> FetchResolutionResponse {
        let types = ["mp4": "video/mp4", "mov": "video/quicktime", "m4v": "video/x-m4v",
                     "webm": "video/webm", "png": "image/png", "gif": "image/gif",
                     "jpg": "image/jpeg", "jpeg": "image/jpeg"]
        if let mime = types[url.pathExtension.lowercased()], ["https", "http"].contains(url.scheme?.lowercased()) {
            return FetchResolutionResponse(status: "ready", mediaURL: url.absoluteString,
                                           filename: url.lastPathComponent, mimeType: mime)
        }
        let worker = AppConfiguration.useWorker
        let requestURL = (worker ? AppConfiguration.workerURL : baseURL).appending(path: "resolve")
        var request = FetchServiceRequestFactory.authorizedRequest(
            url: requestURL, apiKey: worker ? AppConfiguration.workerKey : AppConfiguration.fetchServiceAPIKey
        )
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try JSONEncoder().encode(["url": url.absoluteString])
        let (data, response) = try await session.data(for: request)
        try validate(response: response, data: data)
        return try JSONDecoder().decode(FetchResolutionResponse.self, from: data)
    }

    func poll(jobID: String) async throws -> FetchResolutionResponse {
        let requestURL = baseURL.appending(path: "jobs").appending(path: jobID)
        let (data, response) = try await session.data(for: authorizedRequest(url: requestURL))
        try validate(response: response, data: data)
        return try JSONDecoder().decode(FetchResolutionResponse.self, from: data)
    }

    private func authorizedRequest(url: URL) -> URLRequest {
        FetchServiceRequestFactory.authorizedRequest(url: url)
    }

    private func validate(response: URLResponse, data: Data) throws {
        guard let http = response as? HTTPURLResponse, (200..<300).contains(http.statusCode) else {
            let message = String(data: data, encoding: .utf8) ?? "Unknown server error"
            throw FetchServiceError.invalidResponse(message)
        }
    }
}

enum FetchServiceRequestFactory {
    static func authorizedRequest(
        url: URL,
        apiKey: String? = AppConfiguration.fetchServiceAPIKey
    ) -> URLRequest {
        var request = URLRequest(url: url)
        if let apiKey {
            request.setValue("Bearer \(apiKey)", forHTTPHeaderField: "Authorization")
        }
        return request
    }

    static func downloadRequest(
        url: URL,
        serviceBaseURL: URL = AppConfiguration.default.fetchServiceBaseURL,
        apiKey: String? = AppConfiguration.fetchServiceAPIKey
    ) -> URLRequest {
        guard url.hasSameOrigin(as: serviceBaseURL) else {
            return URLRequest(url: url)
        }
        return authorizedRequest(url: url, apiKey: apiKey)
    }
}

private extension URL {
    func hasSameOrigin(as other: URL) -> Bool {
        scheme?.lowercased() == other.scheme?.lowercased()
            && host?.lowercased() == other.host?.lowercased()
            && port == other.port
    }
}

enum FetchServiceError: LocalizedError {
    case invalidResponse(String)
    case missingMediaURL

    var errorDescription: String? {
        switch self {
        case .invalidResponse(let message):
            return message
        case .missingMediaURL:
            return "The fetch service did not return a downloadable media URL."
        }
    }
}
