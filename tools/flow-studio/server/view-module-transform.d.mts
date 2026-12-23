export declare const PROHIBITED_KEYS: Set<string>;
export declare function stripJsStringsAndComments(source: string): string;
export declare function transformViewSource(viewSource: string): {
  transformed: string;
  exportLines: string[];
};
