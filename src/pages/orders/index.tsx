import type { NextPage } from "next";
import Head from "next/head";
import React, { useCallback, useEffect, useRef, useState } from "react";
import * as XLSX from "xlsx";
import { LoadingBar } from "../../components/LoadingBar";
import { getStockCSV } from "../../services/pencarrie";
import { getProductsBySkus } from "../../services/products";
import { getRalawiseStock } from "../../services/ralawise";
import type { StockCSVData } from "../../types/pencarrie";
import {
  addStockToProducts,
  normalizeSkuForComparison,
} from "../../utils/stock-matcher";
import { showToast } from "../../utils/toast";

const parseCSVLine = (line: string): string[] => {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    const nextChar = line[i + 1];

    if (char === '"') {
      if (inQuotes && nextChar === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === "," && !inQuotes) {
      result.push(current.trim());
      current = "";
    } else {
      current += char;
    }
  }
  result.push(current.trim());
  return result;
};

type ProductFieldKey =
  | "frontImage"
  | "title"
  | "brand"
  | "colourwayName"
  | "size"
  | "singleListPrice"
  | "category";

const PRODUCT_FIELD_CONFIG: Record<
  ProductFieldKey,
  { header: string; candidates: string[] }
> = {
  frontImage: {
    header: "Front Image",
    candidates: ["front image", "image", "product image", "front_image"],
  },
  title: {
    header: "Title",
    candidates: ["title", "product title", "name"],
  },
  brand: {
    header: "Brand",
    candidates: ["brand"],
  },
  colourwayName: {
    header: "Colourway Name",
    candidates: ["colourway name", "colourway", "colorway name", "colorway"],
  },
  size: {
    header: "Size",
    candidates: ["size", "product size"],
  },
  singleListPrice: {
    header: "Single List Price",
    candidates: ["single list price", "list price", "price"],
  },
  category: {
    header: "Category",
    candidates: ["category", "type"],
  },
};

const PRODUCT_COLUMN_HEADERS = Object.values(PRODUCT_FIELD_CONFIG).map(
  (config) => config.header
);

const DEFAULT_PRODUCT_FIELD_MAP: Record<ProductFieldKey, string | null> = {
  frontImage: null,
  title: null,
  brand: null,
  colourwayName: null,
  size: null,
  singleListPrice: null,
  category: null,
};

const findHeaderMatch = (
  headers: string[],
  candidates: string[]
): string | null => {
  for (const candidate of candidates) {
    const match = headers.find(
      (header) =>
        header
          .replace(/^\uFEFF/, "")
          .trim()
          .toLowerCase() === candidate.toLowerCase()
    );
    if (match) {
      return match;
    }
  }
  return null;
};

const formatPriceValue = (value: string | undefined): string => {
  if (!value) {
    return "";
  }
  const parsed = Number(value);
  if (Number.isNaN(parsed)) {
    return value;
  }
  return parsed.toFixed(2);
};

const NoImageIcon = () => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    fill="none"
    viewBox="0 0 24 24"
    strokeWidth={1.5}
    stroke="currentColor"
    className="w-6 h-6 text-gray-400"
  >
    <path
      strokeLinecap="round"
      strokeLinejoin="round"
      d="m2.25 15.75 5.159-5.159a2.25 2.25 0 0 1 3.182 0l5.159 5.159m-1.5-1.5 1.409-1.409a2.25 2.25 0 0 1 3.182 0l2.909 2.909m-18 3.75h16.5a1.5 1.5 0 0 0 1.5-1.5V6a1.5 1.5 0 0 0-1.5-1.5H3.75A1.5 1.5 0 0 0 2.25 6v12a1.5 1.5 0 0 0 1.5 1.5Zm10.5-11.25h.008v.008h-.008V8.25Zm.375 0a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0Z"
    />
  </svg>
);

export const Upload: NextPage = () => {
  const [isDragging, setIsDragging] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [csvData, setCsvData] = useState<Record<string, string>[] | null>(null);
  const [tableHeaders, setTableHeaders] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [filteredData, setFilteredData] = useState<
    Record<string, string>[] | null
  >(null);
  const [stockData, setStockData] = useState<StockCSVData | null>(null);
  const [ralawiseStockData, setRalawiseStockData] = useState<Record<
    string,
    { quantity: number; name?: string; color?: string; size?: string }
  > | null>(null);
  const [isFetchingStock, setIsFetchingStock] = useState(false);
  const [productsWithStock, setProductsWithStock] = useState<
    Array<
      Record<string, any> & {
        stockQuantity: number | null;
        ralawiseStockQuantity: number | null;
      }
    >
  >([]);
  const [skuField, setSkuField] = useState<string | null>(null);
  const [isFetchingProducts, setIsFetchingProducts] = useState(false);
  const [productLookup, setProductLookup] = useState<Map<
    string,
    Record<string, string>
  > | null>(null);
  const [productFieldMap, setProductFieldMap] = useState<
    Record<ProductFieldKey, string | null>
  >(DEFAULT_PRODUCT_FIELD_MAP);
  const [supplierFilter, setSupplierFilter] = useState<
    "both" | "pencarrie" | "ralawise"
  >("both");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const fetchLockRef = useRef(false);

  const validateFile = (file: File): boolean => {
    const fileName = file.name.toLowerCase();
    if (!fileName.endsWith(".csv") && !fileName.endsWith(".xlsx")) {
      showToast.error("Please upload a CSV or XLSX file");
      return false;
    }
    return true;
  };

  const parseCSV = useCallback((text: string): Record<string, string>[] => {
    const lines = text.split(/\r?\n/).filter((line) => line.trim());
    if (lines.length === 0) return [];

    const headers = parseCSVLine(lines[0]).map((h) => h.replace(/^"|"$/g, ""));
    const rows: Record<string, string>[] = [];

    for (let i = 1; i < lines.length; i++) {
      const values = parseCSVLine(lines[i]).map((v) => v.replace(/^"|"$/g, ""));

      const isEmptyRow = values.every((value) => value.trim() === "");
      if (isEmptyRow) {
        continue;
      }

      const row: Record<string, string> = {};
      headers.forEach((header, index) => {
        row[header] = values[index] || "";
      });
      rows.push(row);
    }

    return rows;
  }, []);

  const parseXLSX = useCallback(
    async (file: File): Promise<Record<string, string>[]> => {
      const arrayBuffer = await file.arrayBuffer();
      const workbook = XLSX.read(arrayBuffer, { type: "array" });
      const firstSheetName = workbook.SheetNames[0];
      const worksheet = workbook.Sheets[firstSheetName];
      const jsonData = XLSX.utils.sheet_to_json(worksheet, {
        header: 1,
        defval: "",
      }) as any[][];

      if (jsonData.length === 0) return [];

      const headers = jsonData[0].map((h) => String(h || "").trim());
      const rows: Record<string, string>[] = [];

      for (let i = 1; i < jsonData.length; i++) {
        const rowData = jsonData[i];

        // Check if row is completely empty
        const isEmptyRow =
          !rowData ||
          rowData.every((cell: any) => {
            const value = String(cell || "").trim();
            return value === "";
          });

        if (isEmptyRow) {
          continue;
        }

        const row: Record<string, string> = {};
        headers.forEach((header, index) => {
          row[header] = String(rowData[index] || "").trim();
        });
        rows.push(row);
      }

      return rows;
    },
    []
  );

  const handleFile = useCallback(
    async (file: File) => {
      if (!validateFile(file)) {
        return;
      }

      setUploadedFile(file);
      setIsUploading(true);
      setCsvData(null);
      setTableHeaders([]);
      fetchLockRef.current = false;

      try {
        const fileName = file.name.toLowerCase();
        let parsedData: Record<string, string>[];

        if (fileName.endsWith(".xlsx")) {
          parsedData = await parseXLSX(file);
        } else {
          const text = await file.text();
          parsedData = parseCSV(text);
        }

        if (parsedData.length === 0) {
          throw new Error("File is empty or invalid");
        }

        const headers = Object.keys(parsedData[0]);
        setTableHeaders(headers);
        setCsvData(parsedData);
        setFilteredData(parsedData);

        // Auto-detect SKU field
        const detectedSkuField = detectSkuField(headers);
        setSkuField(detectedSkuField);

        // Reset cached lookups when new file is uploaded
        setStockData(null);
        setRalawiseStockData(null);
        setProductsWithStock([]);
        setProductLookup(null);
        setProductFieldMap(DEFAULT_PRODUCT_FIELD_MAP);
      } catch (err) {
        const errorMessage =
          err instanceof Error ? err.message : "Failed to process file";
        showToast.error(errorMessage);
        setUploadedFile(null);
        setCsvData(null);
        setTableHeaders([]);
      } finally {
        setIsUploading(false);
      }
    },
    [parseCSV, parseXLSX]
  );

  const handleDragEnter = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  }, []);

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
  }, []);

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setIsDragging(false);

      const files = e.dataTransfer.files;
      if (files && files.length > 0) {
        handleFile(files[0]);
      }
    },
    [handleFile]
  );

  const handleFileInputChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const files = e.target.files;
      if (files && files.length > 0) {
        const file = files[0];
        handleFile(file);
      }
    },
    [handleFile]
  );

  const handleClick = useCallback((e?: React.MouseEvent) => {
    if (e) {
      e.stopPropagation();
      e.preventDefault();
    }
    if (fileInputRef.current) {
      fileInputRef.current.click();
    }
  }, []);

  const formatFileSize = (bytes: number): string => {
    if (bytes === 0) return "0 Bytes";
    const k = 1024;
    const sizes = ["Bytes", "KB", "MB", "GB"];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return Math.round((bytes / Math.pow(k, i)) * 100) / 100 + " " + sizes[i];
  };

  useEffect(() => {
    if (!csvData) return;

    // Use productsWithStock if available, otherwise use csvData
    let dataToFilter =
      productsWithStock.length > 0 ? (productsWithStock as Record<string, any>[]) : (csvData as Record<string, any>[]);

    // Filter by supplier if a specific supplier is selected
    if (supplierFilter !== "both" && skuField) {
      dataToFilter = dataToFilter.filter((row) => {
        const sku = String(row[skuField] || "").trim();
        const isRalawise = sku.startsWith("RAL+");
        
        if (supplierFilter === "pencarrie") {
          return !isRalawise;
        } else if (supplierFilter === "ralawise") {
          return isRalawise;
        }
        return true;
      });
    }

    if (!searchQuery.trim()) {
      setFilteredData(dataToFilter as Record<string, string>[]);
      return;
    }

    const filtered = dataToFilter.filter((row) => {
      return Object.values(row).some((value) =>
        String(value).toLowerCase().includes(searchQuery.toLowerCase())
      );
    });
    setFilteredData(filtered as Record<string, string>[]);
  }, [searchQuery, csvData, productsWithStock, supplierFilter, skuField]);

  /**
   * Detect SKU field from column headers
   */
  const detectSkuField = useCallback((headers: string[]): string | null => {
    for (const header of headers) {
      const cleanHeader = header
        .replace(/^\uFEFF/, "")
        .trim()
        .toLowerCase();
      if (cleanHeader === "sku") {
        return header;
      }
    }
    return null;
  }, []);

  /**
   * Auto-fetch stock when file is loaded and SKU field is detected
   */
  useEffect(() => {
    const fetchStock = async () => {
      if (!csvData?.length || !skuField) {
        return;
      }

      if (stockData && ralawiseStockData) {
        return;
      }

      if (fetchLockRef.current) {
        return;
      }
      fetchLockRef.current = true;

      setIsFetchingStock(true);

      // Define independent fetch operations
      const fetchPenCarrie = async () => {
        if (stockData) return;
        if (supplierFilter === "ralawise") return;

        const hasPenCarrieSkus = csvData.some((row) => {
          const s = String(row[skuField] || "").trim();
          return s && !s.startsWith("RAL+");
        });

        if (!hasPenCarrieSkus) {
          return;
        }

        try {
          const stock = await getStockCSV({ customerCode: "" });
          setStockData(stock);
        } catch (error) {
          console.error("Failed to fetch PenCarrie stock:", error);
          let message = "Failed to fetch PenCarrie stock";
          if (error instanceof Error) {
            message = error.message;
          } else if (
            error &&
            typeof error === "object" &&
            "message" in error &&
            typeof (error as any).message === "string"
          ) {
            message = (error as any).message;
          } else if (
            error &&
            typeof error === "object" &&
            "status" in error &&
            "statusText" in error
          ) {
            message = `PC Stock API error: ${(error as any).status} ${
              (error as any).statusText
            }`;
          }
          showToast.error(message);
        }
      };

      const fetchRalawise = async () => {
        if (ralawiseStockData) return;
        if (supplierFilter === "pencarrie") return;

        try {
          const ralSkus = csvData
            .map((row) => row[skuField])
            .filter(Boolean)
            .map((s) => String(s).trim())
            .filter((s) => s.startsWith("RAL+"));

          const cleanRalSkus = ralSkus
            .map((s) => {
              const parts = s.split("+");
              return parts.length > 1 ? parts[1] : s;
            })
            .filter(Boolean);

          if (cleanRalSkus.length > 0) {
            const ralStock = await getRalawiseStock(cleanRalSkus);
            setRalawiseStockData(ralStock);
          }
        } catch (error) {
          console.error("Failed to fetch Ralawise stock:", error);
          showToast.error("Failed to fetch Ralawise stock");
        }
      };

      await Promise.all([fetchPenCarrie(), fetchRalawise()]);
      setIsFetchingStock(false);
    };

    fetchStock();
  }, [csvData, skuField, stockData, ralawiseStockData, supplierFilter]);

  /**
   * Fetch product metadata only for SKUs present in the uploaded file
   */
  useEffect(() => {
    let isCancelled = false;

    const fetchProducts = async () => {
      if (!csvData?.length || !skuField || productLookup) {
        return;
      }

      if (supplierFilter === "ralawise") {
        setIsFetchingProducts(false);
        return;
      }

      const normalizedSkus = Array.from(
        new Set(
          csvData
            .map((row) => row[skuField])
            .filter(Boolean)
            .map((s) => String(s).trim())
        )
      );
      setIsFetchingProducts(true);
      try {
        const matchedProducts = await getProductsBySkus(normalizedSkus);

        if (isCancelled) {
          return;
        }

        if (!matchedProducts.length) {
          showToast.error("No matching products found for provided SKUs");
          return;
        }

        const headers = Object.keys(matchedProducts[0]);
        const productSkuField = detectSkuField(headers);

        if (!productSkuField) {
          showToast.error("Unable to detect SKU field in product catalog");
          return;
        }

        const lookup = new Map<string, Record<string, string>>();
        matchedProducts.forEach((product) => {
          const skuValue = product[productSkuField];
          if (!skuValue) {
            return;
          }
          const normalizedSku = normalizeSkuForComparison(String(skuValue));
          if (!normalizedSku || lookup.has(normalizedSku)) {
            return;
          }
          lookup.set(normalizedSku, product);
        });

        setProductLookup(lookup);
        setProductFieldMap({
          frontImage: findHeaderMatch(
            headers,
            PRODUCT_FIELD_CONFIG.frontImage.candidates
          ),
          title: findHeaderMatch(
            headers,
            PRODUCT_FIELD_CONFIG.title.candidates
          ),
          brand: findHeaderMatch(
            headers,
            PRODUCT_FIELD_CONFIG.brand.candidates
          ),
          colourwayName: findHeaderMatch(
            headers,
            PRODUCT_FIELD_CONFIG.colourwayName.candidates
          ),
          size: findHeaderMatch(headers, PRODUCT_FIELD_CONFIG.size.candidates),
          singleListPrice: findHeaderMatch(
            headers,
            PRODUCT_FIELD_CONFIG.singleListPrice.candidates
          ),
          category: findHeaderMatch(
            headers,
            PRODUCT_FIELD_CONFIG.category.candidates
          ),
        });
      } catch (error) {
        if (!isCancelled) {
          const message =
            error instanceof Error
              ? error.message
              : "Failed to fetch product catalog";
          showToast.error(message);
        }
      } finally {
        if (!isCancelled) {
          setIsFetchingProducts(false);
        }
      }
    };

    fetchProducts();

    return () => {
      isCancelled = true;
    };
  }, [csvData, skuField, productLookup, detectSkuField, supplierFilter]);

  useEffect(() => {
    if (!csvData?.length || !skuField) {
      return;
    }

    if (!stockData && !productLookup && !ralawiseStockData) {
      return;
    }

    let enrichedRows: Array<
      Record<string, string> & {
        stockQuantity?: number | null;
        ralawiseStockQuantity?: number | null;
      }
    > = (stockData && (supplierFilter === "both" || supplierFilter === "pencarrie"))
      ? addStockToProducts(csvData, stockData, skuField)
      : csvData.map((row) => ({ ...row }));

    if (productLookup) {
      enrichedRows = enrichedRows.map((row) => {
        const updatedRow: Record<string, any> = { ...row };
        PRODUCT_COLUMN_HEADERS.forEach((header) => {
          if (!(header in updatedRow)) {
            updatedRow[header] = "";
          }
        });

        const skuValue = row[skuField];
        if (!skuValue) {
          return updatedRow;
        }

        const normalizedSku = normalizeSkuForComparison(String(skuValue));
        const matchedProduct = productLookup.get(normalizedSku);

        if (!matchedProduct) {
          return updatedRow;
        }

        (Object.keys(PRODUCT_FIELD_CONFIG) as ProductFieldKey[]).forEach(
          (key) => {
            const config = PRODUCT_FIELD_CONFIG[key];
            const sourceField = productFieldMap[key];
            if (!sourceField) {
              updatedRow[config.header] = "";
              return;
            }

            const sourceValue = matchedProduct[sourceField];
            if (key === "singleListPrice") {
              updatedRow[config.header] = formatPriceValue(sourceValue);
            } else {
              updatedRow[config.header] = sourceValue || "";
            }
          }
        );

        return updatedRow;
      });
    }

    setProductsWithStock(
      enrichedRows.map((row) => {
        const existingQuantity = (row as any).stockQuantity;

        let displayStock: number | null = null;
        let isRalawise = false;

        const skuValue = row[skuField];
        if (skuValue) {
          const skuStr = String(skuValue).trim();
          if (skuStr.startsWith("RAL+")) {
            isRalawise = true;
            if (ralawiseStockData && (supplierFilter === "both" || supplierFilter === "ralawise")) {
              const parts = skuStr.split("+");
              const cleanSku = parts.length > 1 ? parts[1] : skuStr;
              if (ralawiseStockData[cleanSku] !== undefined) {
                const data = ralawiseStockData[cleanSku];
                displayStock = data.quantity;

                // Populate product metadata if missing
                if (data.name && !row[PRODUCT_FIELD_CONFIG.title.header]) {
                  row[PRODUCT_FIELD_CONFIG.title.header] = data.name;
                }
                if (
                  data.color &&
                  !row[PRODUCT_FIELD_CONFIG.colourwayName.header]
                ) {
                  row[PRODUCT_FIELD_CONFIG.colourwayName.header] = data.color;
                }
                if (data.size && !row[PRODUCT_FIELD_CONFIG.size.header]) {
                  row[PRODUCT_FIELD_CONFIG.size.header] = data.size;
                }
              }
            }
          } else {
            if (supplierFilter === "both" || supplierFilter === "pencarrie") {
              if (typeof existingQuantity === "number") {
                displayStock = existingQuantity;
              } else if (
                existingQuantity !== undefined &&
                existingQuantity !== null &&
                !Number.isNaN(Number(existingQuantity))
              ) {
                displayStock = Number(existingQuantity);
              }
            }
          }
        }

        return {
          ...row,
          stockQuantity: displayStock,
          // Keep raw values if needed for debugging, but UI will use stockQuantity
          ralawiseStockQuantity: isRalawise ? displayStock : null,
          isRalawiseProduct: isRalawise,
        };
      })
    );
  }, [
    csvData,
    skuField,
    stockData,
    ralawiseStockData,
    productLookup,
    productFieldMap,
    supplierFilter,
  ]);

  /**
   * Ensure derived columns (product metadata & stock) exist in the table
   */
  useEffect(() => {
    if (!tableHeaders.length || !skuField) {
      return;
    }

    const frontImageHeader = PRODUCT_FIELD_CONFIG.frontImage.header;

    setTableHeaders((current) => {
      if (!current.length) {
        return current;
      }

      // 1. Identify all available columns
      const availableHeaders = new Set(current);
      
      // Ensure specific enriched headers exist if needed
      const needsProductColumns = Boolean(productLookup || ralawiseStockData);
      const hasAnyStockData = Boolean(stockData || ralawiseStockData);

      if (needsProductColumns) {
        PRODUCT_COLUMN_HEADERS.forEach(h => availableHeaders.add(h));
      }
      if (hasAnyStockData) {
        availableHeaders.add("Stock");
      }

      // 2. Define the exact start order
      const startOrder = [
        frontImageHeader,
        skuField,
        "Stock"
      ].filter((h): h is string => h !== null && availableHeaders.has(h));

      // 3. Collect the rest of the columns
      const seen = new Set(startOrder);
      const rest = Array.from(availableHeaders).filter(h => !seen.has(h));

      // 4. Combine
      const nextHeaders = [...startOrder, ...rest];

      // Check if order actually changed to avoid infinite loops
      const isDifferent = 
        nextHeaders.length !== current.length || 
        nextHeaders.some((h, i) => h !== current[i]);

      return isDifferent ? nextHeaders : current;
    });
  }, [tableHeaders, skuField, productLookup, stockData, ralawiseStockData]);

  const isImageField = (header: string): boolean => {
    const cleanHeader = header
      .replace(/^\uFEFF/, "")
      .trim()
      .toLowerCase();
    return (
      cleanHeader.includes("image") ||
      cleanHeader.includes("img") ||
      cleanHeader.includes("photo")
    );
  };

  /**
   * Format header name to be more readable
   * Converts "product-name" → "Product Name", "product_name" → "Product Name", etc.
   */
  const formatHeaderName = (header: string): string => {
    // Remove BOM and trim
    let formatted = header.replace(/^\uFEFF/, "").trim();

    // Replace underscores and hyphens with spaces
    formatted = formatted.replace(/[_-]/g, " ");

    // Split by spaces and capitalize each word
    const words = formatted.split(/\s+/).filter((word) => word.length > 0);
    const capitalized = words
      .map((word) => {
        // Handle camelCase: "productName" → "Product Name"
        if (/^[a-z]+[A-Z]/.test(word)) {
          return word.replace(/([a-z])([A-Z])/g, "$1 $2");
        }
        return word;
      })
      .join(" ");

    // Capitalize first letter of each word
    return capitalized
      .split(" ")
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
      .join(" ");
  };

  /**
   * Stock quantity cell component with minimalist indicators
   */
  const StockQuantityCell = ({
    quantity,
  }: {
    quantity: number | null | undefined;
  }) => {
    const isValidQuantity = quantity != null && typeof quantity === "number";
    
    // Minimalist color mapping for status dots
    let dotColor = "bg-gray-300";
    let statusText = "N/A";

    if (isValidQuantity) {
      if (quantity === 0) {
        dotColor = "bg-rose-500";
        statusText = "Out of Stock";
      } else if (quantity < 10) {
        dotColor = "bg-orange-400";
        statusText = "Low Stock";
      } else if (quantity < 50) {
        dotColor = "bg-amber-400";
        statusText = "Limited";
      } else {
        dotColor = "bg-emerald-500";
        statusText = "In Stock";
      }
    }

    return (
      <div className="flex items-center gap-3">
        <div className={`w-1.5 h-1.5 rounded-full shrink-0 ${isValidQuantity ? dotColor : 'bg-gray-300 shadow-sm animate-pulse'}`}></div>
        <div className="flex flex-col">
          <p className={`text-xs font-bold tracking-tight ${isValidQuantity ? 'text-gray-900' : 'text-gray-400'}`}>
            {isValidQuantity ? quantity.toLocaleString() : "—"}
          </p>
        </div>
      </div>
    );
  };

  const canExport =
    Boolean(productLookup && (stockData || ralawiseStockData)) &&
    Boolean(filteredData && filteredData.length > 0);

  const handleExport = useCallback(() => {
    if (!canExport || !filteredData || filteredData.length === 0) {
      return;
    }

    const exportHeaders = tableHeaders.filter(
      (header) => header !== PRODUCT_FIELD_CONFIG.frontImage.header
    );

    const rows = filteredData.map((row) => {
      const typedRow = row as Record<string, any>;
      const exportRow: Record<string, string | number | null> = {};

      exportHeaders.forEach((header) => {
        if (header === "Stock") {
          // Use the consolidated stockQuantity field
          const quantity = typedRow.stockQuantity;
          exportRow[header] =
            typeof quantity === "number" || quantity === null
              ? quantity
              : quantity ?? "";
        } else {
          exportRow[header] = typedRow[header] ?? "";
        }
      });

      return exportRow;
    });

    const headerRow = exportHeaders.map((header) => formatHeaderName(header));
    const csvRows = [
      headerRow,
      ...rows.map((row) => exportHeaders.map((header) => row[header] ?? "")),
    ];

    const csvContent = csvRows
      .map((row) =>
        row
          .map((cell) => {
            if (cell === null || cell === undefined || cell === "") {
              return "";
            }
            const stringValue = String(cell);
            if (/[",\n]/.test(stringValue)) {
              return `"${stringValue.replace(/"/g, '""')}"`;
            }
            return stringValue;
          })
          .join(",")
      )
      .join("\n");

    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    const baseName = uploadedFile?.name?.replace(/\.[^/.]+$/, "") || "orders";
    const timestamp = new Date().toISOString().split("T")[0];
    link.download = `${baseName}-export-${timestamp}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }, [canExport, filteredData, stockData, tableHeaders, uploadedFile]);

  // Dynamic title based on uploaded file
  const pageTitle = uploadedFile ? `${uploadedFile.name} - Orders` : "Orders";


  /**
   * Modern Supplier Chip component
   */
  const SupplierChip = ({ 
    id, 
    label, 
    active, 
    onClick,
    icon
  }: { 
    id: string; 
    label: string; 
    active: boolean; 
    onClick: () => void;
    icon: React.ReactNode;
  }) => (
    <button
      onClick={onClick}
      className={`flex items-center gap-2 px-4 py-2 rounded-full text-sm font-medium transition-all duration-300 border ${
        active 
          ? 'bg-indigo-50 border-indigo-600 text-indigo-700 shadow-sm' 
          : 'bg-white border-gray-200 text-gray-600 hover:border-gray-300 hover:bg-gray-50'
      }`}
      style={{
        boxShadow: active ? '0 2px 4px rgba(79, 70, 229, 0.1)' : 'none',
      }}
    >
      <span className={`w-5 h-5 flex items-center justify-center rounded-full ${active ? 'bg-indigo-600 text-white' : 'bg-gray-100 text-gray-500'}`}>
        {icon}
      </span>
      {label}
      {active && (
        <svg className="w-4 h-4 ml-1" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
        </svg>
      )}
    </button>
  );

  return (
    <>
      <Head>
        <title>{pageTitle}</title>
      </Head>
      <LoadingBar
        loading={isUploading || isFetchingStock || isFetchingProducts}
        color="#5B4DFF"
      />
      <div className="h-[calc(100vh-64px)] flex flex-col overflow-hidden bg-indigo-50/10">
        <div className="w-full px-4 md:px-6 lg:px-8 py-4 flex-shrink-0 border-b border-indigo-100/50 bg-white/80 backdrop-blur-xl shadow-[0_1px_3px_rgba(79,70,229,0.02)] relative">
          <div className="absolute inset-0 bg-indigo-50/5 pointer-events-none"></div>
          <div className="max-w-9xl mx-auto flex flex-col md:flex-row md:items-center justify-between gap-4 relative z-10">
            <div className="flex items-center gap-6">
              <div className="flex items-center gap-3">
                <div className="w-1 h-5 bg-gradient-to-b from-violet-600 to-indigo-600 rounded-full shadow-[0_0_12px_rgba(124,58,237,0.4)]"></div>
                <h3 className="text-xl font-black tracking-tight text-gray-900">
                  Orders
                </h3>
                {(isFetchingStock || isFetchingProducts) && (
                  <div className="flex items-center ml-2">
                    <div className="w-4 h-4 border-2 border-indigo-600/30 border-t-indigo-600 rounded-full animate-spin"></div>
                  </div>
                )}
              </div>
            </div>
            
            <div className="flex items-center gap-3">
              <span className="text-[10px] uppercase font-black tracking-widest text-gray-400">
                Supplier
              </span>
              <div className="flex flex-wrap items-center gap-2 bg-white/50 p-1.5 rounded-2xl border border-gray-100 shadow-sm">
                <SupplierChip 
                  id="both" 
                  label="All Suppliers" 
                  active={supplierFilter === "both"}
                  onClick={() => setSupplierFilter("both")}
                  icon={<span className="text-[10px] font-bold">A</span>}
                />
                <SupplierChip 
                  id="pencarrie" 
                  label="Pencarrie" 
                  active={supplierFilter === "pencarrie"}
                  onClick={() => setSupplierFilter("pencarrie")}
                  icon={<span className="text-[10px] font-bold">P</span>}
                />
                <SupplierChip 
                  id="ralawise" 
                  label="Ralawise" 
                  active={supplierFilter === "ralawise"}
                  onClick={() => setSupplierFilter("ralawise")}
                  icon={<span className="text-[10px] font-bold">R</span>}
                />
              </div>
            </div>
          </div>
        </div>

        {!csvData && (
          <div className="flex-1 min-h-0 w-full overflow-hidden flex flex-col items-center justify-center bg-gray-50/20">
            <div className="max-w-4xl w-full px-6 py-12 flex flex-col items-center">
              {/* Select File Area */}

              <div
                onDragEnter={handleDragEnter}
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                onClick={handleClick}
                className={`w-full transition-all duration-500 cursor-pointer relative group rounded-[3rem] border-2 border-dashed flex flex-col items-center justify-center overflow-hidden min-h-[550px] ${
                  isDragging
                    ? "border-indigo-500 bg-indigo-50/50 scale-[0.98] shadow-2xl shadow-indigo-200/50"
                    : "border-gray-200 bg-white shadow-[0_20px_50px_rgba(79,70,229,0.05)] hover:border-indigo-300 hover:shadow-[0_20px_50px_rgba(79,70,229,0.1)]"
                }`}
              >
                {/* Glassmorphism Background Elements */}
                <div className="absolute top-0 left-0 w-full h-full overflow-hidden pointer-events-none">
                  <div className="absolute top-[-10%] right-[-5%] w-64 h-64 bg-indigo-50 rounded-full blur-[80px] opacity-60"></div>
                  <div className="absolute bottom-[-10%] left-[-5%] w-64 h-64 bg-purple-50 rounded-full blur-[80px] opacity-60"></div>
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,.xlsx"
                  onChange={handleFileInputChange}
                  onClick={(e) => e.stopPropagation()}
                  className="hidden"
                />

                <div className="flex flex-col items-center relative z-10">
                  {isUploading ? (
                    <div className="flex flex-col items-center">
                      <div className="w-16 h-16 border-4 border-indigo-600/20 border-t-indigo-600 rounded-full animate-spin mb-4"></div>
                      <p className="text-lg font-bold text-gray-900">Processing File...</p>
                    </div>
                  ) : (
                    <>
                      <div className={`w-24 h-24 mb-8 rounded-3xl flex items-center justify-center transition-all duration-500 shadow-xl ${isDragging ? 'bg-indigo-600 scale-110 rotate-12' : 'bg-white border border-gray-50 group-hover:scale-110 group-hover:-translate-y-2'}`}>
                        <svg
                          className={`w-10 h-10 transition-all duration-500 ${isDragging ? 'text-white' : 'text-indigo-600 group-hover:rotate-12'}`}
                          fill="none"
                          stroke="currentColor"
                          viewBox="0 0 24 24"
                        >
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth={1.5}
                            d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12"
                          />
                        </svg>
                      </div>

                      <h4 className="text-3xl font-black text-gray-900 mb-3 tracking-tight">
                        {isDragging ? "Drop to process" : "Import Orders"}
                      </h4>
                      <p className="text-gray-500 font-medium mb-10 max-w-sm text-center leading-relaxed">
                        Drag and drop your spreadsheet or <span className="text-indigo-600 font-bold underline decoration-2 underline-offset-4 cursor-pointer">browse your files</span>
                      </p>

                      <div className="flex gap-4">
                        <div className="flex items-center gap-2 px-4 py-2 bg-gray-50/80 backdrop-blur-sm rounded-full border border-gray-100 text-[10px] font-bold text-gray-500 uppercase tracking-widest shadow-sm">
                          <div className="w-1.5 h-1.5 rounded-full bg-green-500"></div>
                          CSV Support
                        </div>
                        <div className="flex items-center gap-2 px-4 py-2 bg-gray-50/80 backdrop-blur-sm rounded-full border border-gray-100 text-[10px] font-bold text-gray-500 uppercase tracking-widest shadow-sm">
                          <div className="w-1.5 h-1.5 rounded-full bg-green-500"></div>
                          XLSX Support
                        </div>
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

          {/* CSV Data Table */}
          {csvData && csvData.length > 0 && (
            <div className="flex-1 min-h-0 w-full overflow-hidden flex flex-col items-center bg-gray-50/10">
              <div className="w-full max-w-[98%] mx-auto px-4 sm:px-6 lg:px-8 mt-6 mb-6 flex flex-col flex-1 overflow-hidden bg-white rounded-3xl border border-gray-100 shadow-[0_8px_30px_rgb(0,0,0,0.04)]">
                <div className="py-6 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 border-b border-gray-50">
                  {uploadedFile && (
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-indigo-50 flex items-center justify-center text-indigo-600">
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                        </svg>
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-bold text-gray-900 truncate">{uploadedFile.name}</p>
                        <p className="text-[10px] uppercase font-black tracking-widest text-gray-400">{formatFileSize(uploadedFile.size)}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setUploadedFile(null);
                          setCsvData(null);
                          setTableHeaders([]);
                          setFilteredData(null);
                          setSearchQuery("");
                          setStockData(null);
                          setProductsWithStock([]);
                          setSkuField(null);
                          setProductLookup(null);
                          setProductFieldMap(DEFAULT_PRODUCT_FIELD_MAP);
                          if (fileInputRef.current) {
                            fileInputRef.current.value = "";
                          }
                        }}
                        className="p-2 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50 transition-all duration-200"
                      >
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                        </svg>
                      </button>
                    </div>
                  )}
                  <div className="w-full sm:w-auto flex flex-col sm:flex-row gap-3 sm:items-center">
                    <div className="relative group">
                      <input
                        className="w-full sm:min-w-[300px] pr-12 h-11 pl-4 text-sm rounded-xl border border-gray-200 bg-gray-50/50 transition-all duration-300 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 group-hover:bg-white"
                        placeholder="Search records..."
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                      />
                      <div className="absolute right-4 top-1/2 -translate-y-1/2 text-gray-400">
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                        </svg>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleExport}
                      disabled={!canExport}
                      className={`h-11 px-6 rounded-xl text-sm font-bold transition-all duration-300 flex items-center gap-2 shadow-lg hover:shadow-indigo-200/50 ${
                        canExport 
                          ? "bg-indigo-600 text-white hover:bg-indigo-700 hover:-translate-y-0.5" 
                          : "bg-gray-100 text-gray-400 cursor-not-allowed shadow-none"
                      }`}
                    >
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a2 2 0 002 2h12a2 2 0 002-2v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                      </svg>
                      Export
                    </button>
                  </div>
                </div>

                  <div className="flex-1 overflow-auto hide-scrollbar">
                    <table className="text-left w-full table-auto border-separate border-spacing-0">
                      <thead className="sticky top-0 z-10 bg-white/80 backdrop-blur-md">
                        <tr>
                          {tableHeaders.map((header) => (
                            <th
                              key={header}
                              className="px-6 py-2.5 border-b border-gray-100 text-[10px] font-black uppercase tracking-[0.2em] text-gray-400 first:pl-8 last:pr-8"
                            >
                              {formatHeaderName(header)}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-50">
                        {filteredData && filteredData.length > 0 ? (
                          filteredData.map((row, index) => (
                            <tr
                              key={index}
                              className={`group transition-all duration-200 hover:bg-violet-100/40 ${
                                index % 2 === 0 ? "bg-white" : "bg-violet-100/25"
                              }`}
                            >
                              {tableHeaders.map((header) => (
                                <td key={header} className="px-6 py-2.5 first:pl-8 last:pr-8">
                                  {header === "Stock" ? (
                                    <StockQuantityCell quantity={(row as any).stockQuantity} />
                                  ) : isImageField(header) ? (
                                    <div className="w-12 h-12 rounded-xl border border-gray-100 overflow-hidden bg-gray-50">
                                      {row[header] ? (
                                        <img
                                          src={row[header]}
                                          alt="Product"
                                          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-110"
                                          onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }}
                                        />
                                      ) : (
                                        <div className="w-full h-full flex items-center justify-center text-gray-300">
                                          <NoImageIcon />
                                        </div>
                                      )}
                                    </div>
                                  ) : (
                                    <p className="text-xs font-semibold text-gray-900 leading-relaxed">
                                      {row[header] || "—"}
                                    </p>
                                  )}
                                </td>
                              ))}
                            </tr>
                          ))
                        ) : (
                          <tr>
                            <td colSpan={tableHeaders.length} className="px-6 py-20 text-center">
                              <div className="flex flex-col items-center">
                                <div className="w-12 h-12 rounded-full bg-gray-50 flex items-center justify-center text-gray-400 mb-3">
                                  <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                                  </svg>
                                </div>
                                <p className="text-sm font-bold text-gray-900">No matching records</p>
                                <p className="text-xs text-gray-400 mt-1">Try adjusting your search criteria</p>
                              </div>
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
              </div>
            </div>
          )}
        </div>
    </>
  );
};

export default Upload;
