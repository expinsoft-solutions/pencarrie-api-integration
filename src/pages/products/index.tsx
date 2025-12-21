import type { NextPage } from "next";
import Head from "next/head";
import { useEffect, useState } from "react";
import { LoadingBar } from "../../components/LoadingBar";
import { showToast } from "../../utils/toast";

export const Products: NextPage = () => {
  const [loading, setLoading] = useState(false);
  const [currentData, setCurrentData] = useState<
    Record<string, string>[] | null
  >(null);
  const [filteredData, setFilteredData] = useState<
    Record<string, string>[] | null
  >(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(0);
  const [totalRecords, setTotalRecords] = useState(0);
  const [csvFilename, setCsvFilename] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [tableHeaders, setTableHeaders] = useState<string[]>([]);
  const [allHeaders, setAllHeaders] = useState<string[]>([]);
  const [perPage, setPerPage] = useState(500);
  const [pageSize, setPageSize] = useState(500);

  const displayFields = [
    "Front Image",
    "﻿SKU",
    "StockQuantity",
    "Title",
    "Single List Price",
    "Type",
    "Brand",
    "Supplier Code",
  ];

  const loadPage = async (page: number, itemsPerPage: number = perPage) => {
    setLoading(true);

    try {
      const response = await fetch(
        `/api/products?page=${page}&perPage=${itemsPerPage}`
      );

      const data = await response.json();

      if (!response.ok || !data.success) {
        const errorMessage = data.error || `HTTP error! status: ${response.status}`;
        showToast.error(errorMessage);
        return;
      }

      if (data.data) {
        setCurrentData(data.data);
        setFilteredData(data.data);
        setCurrentPage(data.page || page);
        setTotalPages(data.totalPages || 0);
        setTotalRecords(data.totalRecords || 0);
        setPageSize(data.pageSize || itemsPerPage);
        setCsvFilename(data.filename || "products.csv");

        if (data.data.length > 0) {
          const allKeys = Object.keys(data.data[0]);
          setAllHeaders(allKeys);

          const orderedHeaders = displayFields
            .map((field) => {
              let found = allKeys.find((key) => key === field);
              if (found) return found;

              found = allKeys.find(
                (key) => key.toLowerCase().trim() === field.toLowerCase().trim()
              );
              if (found) return found;

              if (field.includes("SKU")) {
                found = allKeys.find(
                  (key) =>
                    key
                      .replace(/^\uFEFF/, "")
                      .toLowerCase()
                      .trim() === "sku"
                );
                if (found) return found;
              }

              return null;
            })
            .filter(Boolean) as string[];

          setTableHeaders(orderedHeaders);
        }
      }
    } catch (err) {
      const errorMessage =
        err instanceof Error ? err.message : "Failed to fetch page";
      showToast.error(errorMessage);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setCurrentPage(1);
    loadPage(1, perPage);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [perPage]);

  // Filter data based on search query
  useEffect(() => {
    if (!currentData) return;

    if (!searchQuery.trim()) {
      setFilteredData(currentData);
      return;
    }

    const filtered = currentData.filter((row) => {
      return Object.values(row).some((value) =>
        value.toLowerCase().includes(searchQuery.toLowerCase())
      );
    });
    setFilteredData(filtered);
  }, [searchQuery, currentData]);

  const handleNextPage = () => {
    if (currentPage < totalPages) {
      loadPage(currentPage + 1, perPage);
      setSearchQuery("");
    }
  };

  const handlePrevPage = () => {
    if (currentPage > 1) {
      loadPage(currentPage - 1, perPage);
      setSearchQuery("");
    }
  };

  const getStartIndex = () => {
    return (currentPage - 1) * pageSize + 1;
  };

  const getEndIndex = () => {
    if (!filteredData) return 0;
    return (currentPage - 1) * pageSize + filteredData.length;
  };

  const formatHeader = (header: string): string => {
    const cleanHeader = header.replace(/^\uFEFF/, "").trim();
    const lowerHeader = cleanHeader.toLowerCase();

    const fieldMap: Record<string, string> = {
      "front image": "Image",
      title: "Name",
      sku: "SKU",
      "single list price": "Price",
      type: "Category",
      brand: "Brand",
      "supplier code": "Supplier Code",
      "stockquantity": "Stock",
      "stock": "Stock",
    };

    if (fieldMap[lowerHeader]) {
      return fieldMap[lowerHeader];
    }

    return cleanHeader
      .replace(/([A-Z])/g, " $1")
      .replace(/^./, (str) => str.toUpperCase())
      .trim();
  };

  const isImageField = (header: string): boolean => {
    const cleanHeader = header.replace(/^\uFEFF/, "").trim();
    const lowerHeader = cleanHeader.toLowerCase();
    return lowerHeader === "front image";
  };

  const isPriceField = (header: string): boolean => {
    const cleanHeader = header.replace(/^\uFEFF/, "").trim();
    const lowerHeader = cleanHeader.toLowerCase();
    return lowerHeader === "single list price";
  };

  const formatPrice = (value: string | undefined): string => {
    if (!value) return "-";
    const numValue = parseFloat(value);
    if (isNaN(numValue)) return value;
    return `${numValue.toFixed(2)}`;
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

  return (
    <>
      <Head>
        <title>Products | Inventory</title>
      </Head>
      <LoadingBar loading={loading} color="#5B4DFF" />
      <div className="h-[calc(100vh-64px)] flex flex-col overflow-hidden bg-indigo-50/10">
        <div className="w-full px-4 md:px-6 lg:px-8 py-4 flex-shrink-0 border-b border-indigo-100/50 bg-white/80 backdrop-blur-xl shadow-[0_1px_3px_rgba(79,70,229,0.02)] relative">
          <div className="absolute inset-0 bg-indigo-50/5 pointer-events-none"></div>
          <div className="max-w-9xl mx-auto flex flex-col md:flex-row md:items-center justify-between gap-4 relative z-10">
            <div className="flex items-center gap-6">
              <div className="flex items-center gap-3">
                <div className="w-1 h-5 bg-gradient-to-b from-violet-600 to-indigo-600 rounded-full shadow-[0_0_12px_rgba(124,58,237,0.4)]"></div>
                <h3 className="text-xl font-black tracking-tight text-gray-900">
                  Product Inventory
                </h3>
              </div>
            </div>
            
            <div className="flex items-center gap-4">
              <div className="relative group">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                  <svg className="h-4 w-4 text-gray-400 group-focus-within:text-violet-600 transition-colors" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="m21 21-5.197-5.197m0 0A7.5 7.5 0 1 0 5.196 5.196a7.5 7.5 0 0 0 10.607 10.607Z" />
                  </svg>
                </div>
                <input
                  type="text"
                  className="block w-full max-w-sm pl-10 pr-4 h-10 text-xs font-bold bg-gray-50/50 border-gray-100 rounded-xl focus:ring-4 focus:ring-violet-600/5 focus:border-violet-600 transition-all outline-none"
                  placeholder="Search products..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>
            </div>
          </div>
        </div>

        <div className="flex-1 min-h-0 w-full overflow-hidden flex flex-col items-center">
          <div className="w-full max-w-[98%] mx-auto px-4 sm:px-6 lg:px-8 mt-6 mb-6 flex flex-col flex-1 overflow-hidden bg-white rounded-3xl border border-gray-100 shadow-[0_8px_30px_rgb(0,0,0,0.04)]">
            {loading && !currentData && (
              <div className="p-12 text-center flex-1 flex flex-col items-center justify-center">
                <div className="w-12 h-12 border-4 border-indigo-600/20 border-t-indigo-600 rounded-full animate-spin mb-4"></div>
                <p className="text-sm font-bold text-gray-900">Syncing Catalogue</p>
                <p className="text-xs text-gray-400 mt-1 uppercase tracking-widest font-black">Fetching supplier data...</p>
              </div>
            )}

            {filteredData && filteredData.length > 0 ? (
              <>
                <div className="overflow-auto flex-1 hide-scrollbar">
                  <table className="w-full text-left table-auto border-separate border-spacing-0">
                    <thead className="sticky top-0 z-10 bg-white/80 backdrop-blur-md">
                      <tr>
                        {tableHeaders.map((header) => (
                          <th
                            key={header}
                            className="px-6 py-2.5 border-b border-gray-100 text-[10px] font-black uppercase tracking-[0.2em] text-gray-400 first:pl-8 last:pr-8"
                          >
                            {formatHeader(header)}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-50">
                      {filteredData.map((row, index) => (
                        <tr
                          key={index}
                          className={`group transition-all duration-200 hover:bg-violet-100/40 ${
                            index % 2 === 0 ? "bg-white" : "bg-violet-100/20"
                          }`}
                        >
                          {tableHeaders.map((header) => (
                            <td key={header} className="px-6 py-2.5 first:pl-8 last:pr-8">
                              {isImageField(header) && row[header] ? (
                                <div className="w-12 h-12 rounded-xl border border-gray-100 overflow-hidden bg-gray-50">
                                  <img
                                    src={row[header]}
                                    alt="Product"
                                    className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-110"
                                    onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }}
                                  />
                                </div>
                              ) : (header === "StockQuantity" || header === "Stock") ? (
                                <StockQuantityCell quantity={Number(row[header])} />
                              ) : isPriceField(header) ? (
                                <p className="text-xs font-bold text-gray-900">
                                  {formatPrice(row[header])}
                                </p>
                              ) : (
                                <p className="text-xs font-semibold text-gray-900 leading-relaxed truncate max-w-xs">
                                  {row[header] || "—"}
                                </p>
                              )}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="px-8 py-5 border-t border-gray-100 bg-gray-50/30 flex justify-between items-center">
                  <div className="flex flex-col">
                    <p className="text-xs font-bold text-gray-900">
                      Showing {getStartIndex()}-{getEndIndex()}
                    </p>
                    <p className="text-[10px] font-medium text-gray-400 uppercase tracking-wider">
                      of {totalRecords.toLocaleString()} products
                    </p>
                  </div>
                  
                  <div className="flex items-center gap-6">
                    <div className="flex items-center gap-3">
                      <span className="text-[10px] font-black uppercase tracking-widest text-gray-400">Per Page</span>
                      <select
                        value={perPage}
                        onChange={(e) => setPerPage(Number(e.target.value))}
                        className="h-9 pl-3 pr-8 rounded-lg border border-gray-200 text-xs font-bold focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600 transition-all duration-200 outline-none appearance-none bg-white cursor-pointer"
                        style={{
                          backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' fill='none' viewBox='0 0 24 24' stroke='%239CA3AF'%3E%3Cpath stroke-linecap='round' stroke-linejoin='round' stroke-width='2' d='M19 9l-7 7-7-7'/%3E%3C/svg%3E")`,
                          backgroundRepeat: 'no-repeat',
                          backgroundPosition: 'right 0.5rem center',
                          backgroundSize: '1.25rem',
                        }}
                      >
                        <option value={500}>500</option>
                        <option value={1000}>1000</option>
                        <option value={2000}>2000</option>
                        <option value={5000}>5000</option>
                      </select>
                    </div>

                    <div className="flex items-center gap-2">
                       <button
                        onClick={handlePrevPage}
                        disabled={currentPage <= 1 || loading}
                        className="w-9 h-9 flex items-center justify-center rounded-lg border border-gray-200 enabled:hover:bg-white enabled:hover:border-indigo-600 enabled:hover:text-indigo-600 transition-all duration-200 disabled:opacity-30 disabled:cursor-not-allowed"
                      >
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                        </svg>
                      </button>
                      <div className="px-4 h-9 flex items-center justify-center rounded-lg border border-indigo-100 bg-indigo-50/50 text-indigo-700 text-xs font-black">
                        {currentPage} / {totalPages}
                      </div>
                      <button
                        onClick={handleNextPage}
                        disabled={currentPage >= totalPages || loading}
                        className="w-9 h-9 flex items-center justify-center rounded-lg border border-gray-200 enabled:hover:bg-white enabled:hover:border-indigo-600 enabled:hover:text-indigo-600 transition-all duration-200 disabled:opacity-30 disabled:cursor-not-allowed"
                      >
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                        </svg>
                      </button>
                    </div>
                  </div>
                </div>
              </>
            ) : !loading && (
              <div className="p-20 text-center flex-1 flex flex-col items-center justify-center">
                <div className="w-16 h-16 rounded-full bg-gray-50 flex items-center justify-center text-gray-300 mb-4">
                  <svg className="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 13V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7m16 0v5a2 2 0 01-2 2H6a2 2 0 01-2-2v-5m16 0h-2.586a1 1 0 00-.707.293l-2.414 2.414a1 1 0 01-.707.293h-3.172a1 1 0 01-.707-.293l-2.414-2.414A1 1 0 006.586 13H4" />
                  </svg>
                </div>
                <p className="text-sm font-bold text-gray-900">No products found</p>
                <p className="text-xs text-gray-400 mt-1">Try adjusting your search query or check the data source</p>
              </div>
            )}
          </div>
        </div>
      </div>
    </>
  );
};

export default Products;
