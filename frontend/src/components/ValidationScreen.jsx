import React, { useState } from 'react';
import axios from 'axios';
import { useNavigate } from 'react-router-dom';
import { UploadCloud, ArrowLeft, PlayCircle } from 'lucide-react';

const HISTORY_KEY = 'poc_history';
const MAX_HISTORY_ITEMS = 40;

export default function ValidationScreen() {
  const navigate = useNavigate();
  const [queue, setQueue] = useState([]); // Tracks the batch files
  const [isProcessing, setIsProcessing] = useState(false);

  const fileToDataUrl = (file) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = () => resolve(reader.result);
    reader.onerror = (error) => reject(error);
  });

  const saveHistoryWithEviction = (newRecord) => {
    const existing = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
    let next = [newRecord, ...existing].slice(0, MAX_HISTORY_ITEMS);

    while (next.length > 0) {
      try {
        localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
        return true;
      } catch {
        // Remove oldest until size fits quota.
        next = next.slice(0, -1);
      }
    }
    return false;
  };

  const handleFileChange = (e) => {
    const selectedFiles = Array.from(e.target.files);
    if (selectedFiles.length > 0) {
      // Add new files to the queue with a 'waiting' status
      const newItems = selectedFiles.map(file => ({
        id: Math.random().toString(36).substring(7),
        file: file,
        name: file.name,
        status: 'waiting', // waiting | processing | processed | rejected
        reason: null
      }));
      setQueue(prev => [...prev, ...newItems]);
    }
  };

  const handleBatchRun = async () => {
    if (queue.length === 0) return;
    setIsProcessing(true);

    // Filter only files that are waiting to be processed
    const filesToProcess = queue.filter(item => item.status === 'waiting');

    // Update their status to yellow (processing)
    setQueue(prev => prev.map(item => 
      item.status === 'waiting' ? { ...item, status: 'processing' } : item
    ));

    // Fire API calls in parallel (Backend Semaphore will safely throttle to 5 at a time)
    const promises = filesToProcess.map(async (item) => {
      const formData = new FormData();
      formData.append('file', item.file);

      try {
        const response = await axios.post('http://127.0.0.1:8000/api/validate-invoice', formData, {
          headers: { 'Content-Type': 'multipart/form-data' }
        });

        if (response.data.status === "REJECTED") {
          // Rule AA1 Failed (Poor Quality)
          updateQueueItem(item.id, 'rejected', response.data.reason);
        } else {
          // Success! Save to Dashboard Memory
          const reportData = response.data.report;
          
          let overallStatus = 'PASS';
          if (reportData.validation_results.some(r => r.status === 'RETURN')) overallStatus = 'RETURN';
          else if (reportData.validation_results.some(r => r.status === 'INQUIRY')) overallStatus = 'INQUIRY';

          const failedRules = reportData.validation_results.filter(r => r.status !== 'PASS').map(r => r.rule_id).join(', ');
          const backendImage = response?.data?.ocr_data?.display_image || null;
          let recordImage = backendImage;
          if (!recordImage && item.file.type.startsWith('image/')) {
            recordImage = await fileToDataUrl(item.file);
          }

          const newRecord = {
            id: 'INV-' + Math.floor(1000 + Math.random() * 9000),
            filename: item.name,
            vendor: reportData.entities.VendorName || 'Unknown',
            status: overallStatus,
            failedRules: failedRules || 'None',
            date: new Date().toLocaleDateString(),
            report: reportData,
            image: recordImage,
            ocr_data: {
              page_info: response?.data?.ocr_data?.page_info || []
            }
          };

          const stored = saveHistoryWithEviction(newRecord);
          if (!stored) {
            updateQueueItem(item.id, 'rejected', 'Browser storage full. Please clear history and retry.');
            return;
          }
          
          updateQueueItem(item.id, 'processed', 'Added to Validation Queue');
        }
      } catch (error) {
        const backendMsg =
          error?.response?.data?.detail ||
          error?.response?.data?.reason ||
          error?.message ||
          'Server Error';
        updateQueueItem(item.id, 'rejected', backendMsg);
      }
    });

    await Promise.all(promises);
    setIsProcessing(false);
  };

  const updateQueueItem = (id, newStatus, reasonMsg) => {
    setQueue(prev => prev.map(item => 
      item.id === id ? { ...item, status: newStatus, reason: reasonMsg } : item
    ));
  };

  const getStatusDot = (status) => {
    switch (status) {
      case 'waiting': return <div className="w-3 h-3 rounded-full bg-gray-300"></div>;
      case 'processing': return <div className="w-3 h-3 rounded-full bg-yellow-400 animate-pulse shadow-[0_0_8px_rgba(250,204,21,0.8)]"></div>;
      case 'processed': return <div className="w-3 h-3 rounded-full bg-green-500 shadow-[0_0_8px_rgba(34,197,94,0.8)]"></div>;
      case 'rejected': return <div className="w-3 h-3 rounded-full bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.8)]"></div>;
      default: return null;
    }
  };

  return (
    <div className="min-h-screen p-8 bg-gray-50 max-w-[1200px] mx-auto">
      
      {/* Dashboard Button ALWAYS VISIBLE */}
      <div className="flex justify-between items-center mb-6">
        <button 
          onClick={() => navigate('/')}
          className="flex items-center gap-2 text-gray-500 hover:text-blue-600 font-bold transition-colors"
        >
          <ArrowLeft className="w-5 h-5" /> Back to Dashboard
        </button>
      </div>

      <header className="mb-8">
        <h1 className="text-3xl font-extrabold text-gray-900">Batch Intake Hub</h1>
        <p className="text-gray-500">Upload multiple invoices. Files are saved locally and processed asynchronously.</p>
      </header>

      <div className="bg-white p-8 rounded-xl shadow-sm border border-gray-200">
        
        {/* DRAG AND DROP ZONE */}
        <div className="border-2 border-dashed border-gray-300 bg-gray-50 rounded-xl p-8 text-center hover:bg-gray-100 transition-colors mb-8">
          <UploadCloud className="w-12 h-12 text-blue-500 mx-auto mb-3" />
          <p className="text-gray-700 font-semibold mb-1">Drag & Drop invoices here</p>
          <p className="text-gray-400 text-sm mb-4">Supports PDF, PNG, JPG (Multiple files allowed)</p>
          
          <input 
            type="file" 
            multiple 
            accept="image/*,.pdf" 
            onChange={handleFileChange} 
            className="block w-full max-w-xs mx-auto text-sm text-gray-500 file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-sm file:font-semibold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100 cursor-pointer"
          />
        </div>

        {/* BATCH QUEUE LIST */}
        {queue.length > 0 && (
          <div>
            <div className="flex justify-between items-center mb-4">
              <h2 className="text-lg font-bold text-gray-800">Pending Queue ({queue.length})</h2>
              <button 
                onClick={handleBatchRun} 
                disabled={isProcessing || !queue.some(q => q.status === 'waiting')}
                className="bg-blue-600 text-white font-bold py-2 px-6 rounded-lg hover:bg-blue-700 disabled:bg-gray-300 disabled:cursor-not-allowed flex items-center gap-2 transition-colors shadow-sm"
              >
                <PlayCircle className="w-5 h-5" /> 
                {isProcessing ? 'Processing Batch...' : 'Run Batch Processing'}
              </button>
            </div>

            <div className="border border-gray-200 rounded-lg overflow-hidden divide-y divide-gray-100">
              {queue.map((item) => (
                <div key={item.id} className="p-4 flex items-center justify-between bg-white hover:bg-gray-50 transition-colors">
                  <div className="flex items-center gap-4">
                    {/* THE TEAMS DOT */}
                    {getStatusDot(item.status)}
                    <span className="font-medium text-gray-800">{item.name}</span>
                  </div>
                  
                  <div className="text-xs font-semibold text-gray-500 text-right max-w-sm">
                    {item.status === 'waiting' && 'Ready to process'}
                    {item.status === 'processing' && <span className="text-yellow-600">Extracting & Reasoning...</span>}
                    {item.status === 'processed' && <span className="text-green-600">{item.reason}</span>}
                    {item.status === 'rejected' && <span className="text-red-600">{item.reason}</span>}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
