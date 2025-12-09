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
    const dataToFilter =
      productsWithStock.length > 0 ? productsWithStock : csvData;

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
  }, [searchQuery, csvData, productsWithStock]);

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
  }, [csvData, skuField, stockData, ralawiseStockData]);

  /**
   * Fetch product metadata only for SKUs present in the uploaded file
   */
  useEffect(() => {
    let isCancelled = false;

    const fetchProducts = async () => {
      if (!csvData?.length || !skuField || productLookup) {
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
  }, [csvData, skuField, productLookup, detectSkuField]);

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
    > = stockData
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
            if (ralawiseStockData) {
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
  ]);

  /**
   * Ensure derived columns (product metadata & stock) exist in the table
   */
  useEffect(() => {
    if (!tableHeaders.length || !skuField) {
      return;
    }

    const needsProductColumns = Boolean(productLookup || ralawiseStockData);
    const hasAnyStockData = Boolean(stockData || ralawiseStockData);

    if (!needsProductColumns && !hasAnyStockData) {
      return;
    }

    const frontImageHeader = PRODUCT_FIELD_CONFIG.frontImage.header;

    setTableHeaders((current) => {
      if (!current.length) {
        return current;
      }

      let updated = false;
      let nextHeaders = [...current];
      const seenHeaders = new Set(nextHeaders);

      if (needsProductColumns && !seenHeaders.has(frontImageHeader)) {
        nextHeaders = [frontImageHeader, ...nextHeaders];
        seenHeaders.add(frontImageHeader);
        updated = true;
      }

      const columnsToInsert: string[] = [];

      if (needsProductColumns) {
        PRODUCT_COLUMN_HEADERS.forEach((header) => {
          if (header === frontImageHeader) {
            return;
          }
          if (!seenHeaders.has(header)) {
            columnsToInsert.push(header);
            seenHeaders.add(header);
          }
        });
      }

      // Insert product columns near SKU
      if (columnsToInsert.length > 0) {
        const skuIndex = nextHeaders.indexOf(skuField);
        if (skuIndex !== -1) {
          nextHeaders.splice(skuIndex + 1, 0, ...columnsToInsert);
          updated = true;
        } else {
          // Fallback if SKU not found (rare)
          nextHeaders.push(...columnsToInsert);
          updated = true;
        }
      }

      // Always force Stock to be the very last column
      if (hasAnyStockData) {
        // Remove existing Stock if present (to re-add at end)
        const stockIndex = nextHeaders.indexOf("Stock");
        if (stockIndex !== -1) {
          nextHeaders.splice(stockIndex, 1);
        }
        nextHeaders.push("Stock");
        updated = true;
      }

      return updated ? nextHeaders : current;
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
   * Stock quantity cell component
   */
  const StockQuantityCell = ({
    quantity,
  }: {
    quantity: number | null | undefined;
  }) => {
    const isValidQuantity = quantity != null && typeof quantity === "number";

    return (
      <p
        className="text-xs font-medium"
        style={{
          color: "#000000",
        }}
      >
        {isValidQuantity ? quantity.toLocaleString() : "N/A"}
      </p>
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

  return (
    <>
      <Head>
        <title>{pageTitle}</title>
      </Head>
      <LoadingBar
        loading={isUploading || isFetchingStock || isFetchingProducts}
      />
      <div
        className="h-[calc(100vh-64px)] flex flex-col overflow-hidden"
        style={{ backgroundColor: "#FFFFFF" }}
      >
        <div className="w-full px-4 md:px-6 lg:px-8 pt-4 pb-2 flex-shrink-0">
          <div className="w-full flex justify-between items-center pl-3">
            <div>
              <h3
                className="text-xl font-medium"
                style={{ color: "#000000", fontSize: "20px" }}
              >
                Upload File
              </h3>
              <p
                className="text-xs uppercase tracking-wide"
                style={{
                  color: "#4B5563",
                  fontSize: "12px",
                  letterSpacing: "0.05em",
                }}
              >
                Upload and process CSV/XLSX files
              </p>
            </div>
          </div>
        </div>

        <div className="flex-1 min-h-0 px-4 md:px-6 lg:px-8 pb-4 overflow-auto">
          <div
            className={`max-w-90xl mx-auto ${
              !csvData ? "h-full flex items-center" : ""
            }`}
          >
            {!uploadedFile && (
              <div
                onDragEnter={handleDragEnter}
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                onClick={handleClick}
                className="relative cursor-pointer transition-all duration-200 w-full"
                style={{
                  borderWidth: "2px",
                  borderStyle: "dashed",
                  borderColor: isDragging ? "#7C3AED" : "#E5E7EB",
                  backgroundColor: isDragging
                    ? "rgba(124, 58, 237, 0.05)"
                    : "#FFFFFF",
                  borderRadius: "12px",
                  padding: "100px 48px",
                  textAlign: "center",
                  minHeight: "700px",
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                  boxShadow: isDragging
                    ? "0 4px 6px rgba(124, 58, 237, 0.1)"
                    : "0 1px 2px rgba(0,0,0,0.05)",
                }}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,.xlsx"
                  onChange={handleFileInputChange}
                  onClick={(e) => e.stopPropagation()}
                  className="hidden"
                />

                <div className="flex flex-col items-center">
                  <svg
                    className="w-16 h-16 mb-4"
                    style={{ color: isDragging ? "#7C3AED" : "#9CA3AF" }}
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12"
                    />
                  </svg>

                  <p
                    className="text-lg font-medium mb-2"
                    style={{ color: "#000000" }}
                  >
                    {isDragging
                      ? "Drop your file here"
                      : "Drag and drop your CSV/XLSX file here"}
                  </p>
                  <p className="text-sm mb-4" style={{ color: "#6B7280" }}>
                    or click to browse
                  </p>

                  <button
                    type="button"
                    className="px-6 py-2 rounded-lg font-medium transition-all duration-200"
                    style={{
                      backgroundColor: "#7C3AED",
                      color: "#FFFFFF",
                      border: "none",
                      cursor: "pointer",
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.backgroundColor = "#6D28D9";
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.backgroundColor = "#7C3AED";
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (fileInputRef.current) {
                        fileInputRef.current.click();
                      }
                    }}
                  >
                    Select File
                  </button>

                  <p className="text-xs mt-4" style={{ color: "#9CA3AF" }}>
                    CSV and XLSX files are supported
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* CSV Data Table */}
          {csvData && csvData.length > 0 && (
            <div className="mt-4 w-full">
              <div className="mb-4 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                {uploadedFile && (
                  <div
                    className="flex items-center gap-3 p-3 rounded-lg"
                    style={{
                      backgroundColor: "#FFFFFF",
                      borderColor: "#E5E7EB",
                      borderWidth: "1px",
                      boxShadow: "0 1px 2px rgba(0,0,0,0.05)",
                      borderRadius: "8px",
                    }}
                  >
                    <svg
                      className="w-6 h-6 flex-shrink-0"
                      style={{ color: "#7C3AED" }}
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
                      />
                    </svg>
                    <div className="flex-1 min-w-0">
                      <p
                        className="text-sm font-medium truncate"
                        style={{ color: "#000000" }}
                      >
                        {uploadedFile.name}
                      </p>
                      <p className="text-xs" style={{ color: "#6B7280" }}>
                        {formatFileSize(uploadedFile.size)}
                      </p>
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
                      className="ml-2 p-1.5 rounded transition-colors"
                      style={{ color: "#6B7280" }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.color = "#DC2626";
                        e.currentTarget.style.backgroundColor =
                          "rgba(220, 38, 38, 0.1)";
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.color = "#6B7280";
                        e.currentTarget.style.backgroundColor = "transparent";
                      }}
                    >
                      <svg
                        className="w-4 h-4"
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2}
                          d="M6 18L18 6M6 6l12 12"
                        />
                      </svg>
                    </button>
                  </div>
                )}
                <div className="w-full sm:w-auto flex flex-col sm:flex-row gap-3 sm:items-center">
                  <div className="relative sm:min-w-[200px] flex-1 sm:flex-none">
                    <input
                      className="w-full pr-11 h-10 pl-3 py-2 text-sm rounded transition duration-200 ease focus:outline-none shadow-sm focus:shadow-md"
                      style={{
                        backgroundColor: "#FFFFFF",
                        color: "#000000",
                        borderColor: "#E5E7EB",
                        borderWidth: "1px",
                      }}
                      placeholder="Search data..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      onFocus={(e) => (e.target.style.borderColor = "#7C3AED")}
                      onBlur={(e) => (e.target.style.borderColor = "#E5E7EB")}
                    />
                    <button
                      className="absolute h-8 w-8 right-1 top-1 my-auto px-2 flex items-center rounded"
                      style={{ backgroundColor: "#FFFFFF" }}
                      type="button"
                    >
                      <svg
                        xmlns="http://www.w3.org/2000/svg"
                        fill="none"
                        viewBox="0 0 24 24"
                        strokeWidth={3}
                        stroke="currentColor"
                        className="w-8 h-8"
                        style={{ color: "#4B5563" }}
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d="m21 21-5.197-5.197m0 0A7.5 7.5 0 1 0 5.196 5.196a7.5 7.5 0 0 0 10.607 10.607Z"
                        />
                      </svg>
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={handleExport}
                    disabled={!canExport}
                    className="px-4 py-2 rounded-lg text-sm font-medium transition-colors flex items-center justify-center"
                    style={{
                      backgroundColor: canExport ? "#7C3AED" : "#E5E7EB",
                      color: canExport ? "#FFFFFF" : "#9CA3AF",
                      cursor: canExport ? "pointer" : "not-allowed",
                      border: "none",
                      minWidth: "140px",
                    }}
                  >
                    Export
                  </button>
                </div>
              </div>

              <div
                className="relative flex flex-col w-full rounded-lg bg-clip-border overflow-hidden"
                style={{
                  backgroundColor: "#FFFFFF",
                  boxShadow: "0 1px 2px rgba(0,0,0,0.05)",
                  borderRadius: "8px",
                  maxHeight: "calc(100vh - 260px)",
                  overflow: "auto",
                }}
              >
                <div className="overflow-x-auto">
                  <table className="text-left w-full table-auto">
                    <thead className="sticky top-0 z-10">
                      <tr>
                        {tableHeaders.map((header) => (
                          <th
                            key={header}
                            className="px-2 sm:px-3 py-2 border-b whitespace-nowrap"
                            style={{
                              borderColor: "#E5E7EB",
                              backgroundColor: "#FFFFFF",
                              width: "auto",
                            }}
                          >
                            <p
                              className="text-xs sm:text-sm leading-none"
                              style={{ color: "#7C3AED", fontWeight: 600 }}
                            >
                              {formatHeaderName(header)}
                            </p>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {filteredData && filteredData.length > 0 ? (
                        filteredData.map((row, index) => (
                          <tr
                            key={index}
                            className="border-b"
                            style={{
                              borderColor: "#E5E7EB",
                              backgroundColor:
                                index % 2 === 1
                                  ? "rgba(124, 58, 237, 0.03)"
                                  : "transparent",
                            }}
                            onMouseEnter={(e) =>
                              (e.currentTarget.style.backgroundColor =
                                "rgba(124, 58, 237, 0.05)")
                            }
                            onMouseLeave={(e) =>
                              (e.currentTarget.style.backgroundColor =
                                index % 2 === 1
                                  ? "rgba(124, 58, 237, 0.03)"
                                  : "transparent")
                            }
                          >
                            {tableHeaders.map((header) => (
                              <td
                                key={header}
                                className="px-2 sm:px-3 py-2 whitespace-nowrap"
                                style={{ width: "auto" }}
                              >
                                {header === "Stock" ? (
                                  <StockQuantityCell
                                    quantity={(row as any).stockQuantity}
                                  />
                                ) : isImageField(header) ? (
                                  row[header] ? (
                                    <div className="flex items-center">
                                      <img
                                        src={row[header]}
                                        alt="Image"
                                        className="w-8 h-8 sm:w-12 sm:h-12 object-cover rounded"
                                        onError={(e) => {
                                          const target =
                                            e.target as HTMLImageElement;
                                          target.style.display = "none";
                                        }}
                                      />
                                    </div>
                                  ) : (
                                    <div className="flex items-center justify-center w-8 h-8 sm:w-12 sm:h-12 bg-gray-50 rounded border border-gray-200">
                                      <NoImageIcon />
                                    </div>
                                  )
                                ) : (
                                  <p
                                    className="text-xs"
                                    style={{ color: "#000000" }}
                                  >
                                    {row[header] || "-"}
                                  </p>
                                )}
                              </td>
                            ))}
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td
                            colSpan={tableHeaders.length}
                            className="px-3 py-4 text-center"
                            style={{ color: "#6B7280" }}
                          >
                            No data found
                            {searchQuery ? ` matching "${searchQuery}"` : ""}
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
      </div>
    </>
  );
};

export default Upload;
