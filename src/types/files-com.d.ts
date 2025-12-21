declare module 'files.com/lib/Files' {
  export default class Files {
    static setApiKey(apiKey: string): void;
    static setBaseUrl(baseUrl: string): void;
  }
}

declare module 'files.com/lib/models/File' {
  export default class File {
    constructor(params?: { path: string }, options?: { apiKey?: string });
    
    path: string;
    downloadUri?: string;
    attributes?: Record<string, any>;
    
    download(): Promise<File>;
    downloadToFile(destinationPath: string): Promise<void>;
    downloadToStream(writableStream: any): Promise<void>;
  }
}
declare module 'files.com/lib/Errors' {
  export class FilesError extends Error {
    error: string;
    code: number;
    httpCode: number;
  }
  export class NotAuthenticatedError extends FilesError {}
  export class NotAllowedError extends FilesError {}
  export class NotFoundError extends FilesError {}
}
