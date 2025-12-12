import React, { useState } from 'react';
import axios from 'axios';

const API_URL = process.env.REACT_APP_API_URL || 'http://localhost:5000';

const AdminPanel = () => {
  const [file, setFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [uploadResult, setUploadResult] = useState(null);
  const [error, setError] = useState(null);

  const handleFileChange = (e) => {
    const selectedFile = e.target.files[0];
    if (selectedFile && selectedFile.type === 'text/csv') {
      setFile(selectedFile);
      setError(null);
    } else {
      setError('Please select a valid CSV file');
      setFile(null);
    }
  };

  const handleUpload = async () => {
    if (!file) {
      setError('Please select a file first');
      return;
    }

    setUploading(true);
    setError(null);

    const formData = new FormData();
    formData.append('file', file);

    try {
      const response = await axios.post(`${API_URL}/upload`, formData, {
        headers: {
          'Content-Type': 'multipart/form-data',
        },
      });

      if (response.data.success) {
        setUploadResult(response.data);
        setFile(null);
      } else {
        setError(response.data.error || 'Upload failed');
      }
    } catch (err) {
      setError('Failed to upload dataset. Please check the backend is running.');
      console.error('Upload error:', err);
    } finally {
      setUploading(false);
    }
  };

  const downloadSampleData = () => {
    // Create sample CSV data
    const sampleData = `Date,Primary Type,Latitude,Longitude
2023-01-01 10:30:00,THEFT,41.8781,-87.6298
2023-01-01 14:45:00,BATTERY,41.8850,-87.6200
2023-01-01 20:15:00,ASSAULT,41.8900,-87.6150
2023-01-02 02:30:00,ROBBERY,41.8750,-87.6350
2023-01-02 09:00:00,BURGLARY,41.8800,-87.6250
2023-01-02 16:30:00,THEFT,41.8820,-87.6280
2023-01-02 22:00:00,BATTERY,41.8870,-87.6220
2023-01-03 11:15:00,CRIMINAL DAMAGE,41.8790,-87.6310
2023-01-03 17:45:00,MOTOR VEHICLE THEFT,41.8840,-87.6240
2023-01-03 23:30:00,ASSAULT,41.8810,-87.6270`;

    const blob = new Blob([sampleData], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'sample_crime_data.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.URL.revokeObjectURL(url);
  };

  return (
    <div className="max-w-4xl mx-auto animate-fadeIn">
      <div className="bg-white rounded-lg shadow-lg p-8">
        <h1 className="text-3xl font-bold mb-6 text-gray-800">Admin Panel</h1>
        <p className="text-gray-600 mb-8">
          Upload crime datasets and manage the prediction system
        </p>

        {/* Dataset Upload Section */}
        <div className="mb-8 p-6 bg-gray-50 rounded-lg">
          <h2 className="text-xl font-bold mb-4 text-gray-800">Upload Crime Dataset</h2>
          <p className="text-sm text-gray-600 mb-4">
            Upload a CSV file containing crime data. Required columns: Date, Primary Type, Latitude, Longitude
          </p>

          <div className="mb-4">
            <button
              onClick={downloadSampleData}
              className="text-primary hover:text-blue-800 text-sm font-semibold"
            >
              📥 Download Sample CSV Template
            </button>
          </div>

          <div className="mb-4">
            <label className="flex flex-col items-center justify-center w-full h-32 border-2 border-gray-300 border-dashed rounded-lg cursor-pointer bg-white hover:bg-gray-50 transition-colors">
              <div className="flex flex-col items-center justify-center pt-5 pb-6">
                <svg
                  className="w-10 h-10 mb-3 text-gray-400"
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
                <p className="mb-2 text-sm text-gray-500">
                  <span className="font-semibold">Click to upload</span> or drag and drop
                </p>
                <p className="text-xs text-gray-500">CSV files only</p>
              </div>
              <input
                type="file"
                className="hidden"
                accept=".csv"
                onChange={handleFileChange}
              />
            </label>
          </div>

          {file && (
            <div className="mb-4 p-4 bg-blue-50 rounded-lg border border-blue-200">
              <p className="text-sm text-gray-700">
                <strong>Selected file:</strong> {file.name} ({(file.size / 1024).toFixed(2)} KB)
              </p>
            </div>
          )}

          {error && (
            <div className="mb-4 bg-red-50 border-l-4 border-red-400 p-4">
              <p className="text-sm text-red-700">{error}</p>
            </div>
          )}

          <button
            onClick={handleUpload}
            disabled={!file || uploading}
            className="w-full bg-primary text-white py-3 px-6 rounded-lg font-semibold hover:bg-blue-800 transition-colors disabled:bg-gray-400 disabled:cursor-not-allowed"
          >
            {uploading ? (
              <span className="flex items-center justify-center">
                <div className="spinner mr-2"></div>
                Uploading...
              </span>
            ) : (
              '📤 Upload Dataset'
            )}
          </button>
        </div>

        {/* Upload Result */}
        {uploadResult && (
          <div className="mb-8 p-6 bg-green-50 rounded-lg border border-green-200 animate-fadeIn">
            <h3 className="text-lg font-bold text-green-800 mb-3">
              ✅ Upload Successful!
            </h3>
            <div className="text-sm text-gray-700 space-y-2">
              <p><strong>Rows:</strong> {uploadResult.rows.toLocaleString()}</p>
              <p><strong>Columns:</strong> {uploadResult.columns.join(', ')}</p>
            </div>
          </div>
        )}

        {/* Training Instructions */}
        <div className="p-6 bg-yellow-50 rounded-lg border border-yellow-200">
          <h2 className="text-xl font-bold mb-4 text-gray-800">Model Training Instructions</h2>
          <p className="text-sm text-gray-700 mb-4">
            After uploading the dataset, you need to train the ML model. Follow these steps:
          </p>
          <ol className="list-decimal list-inside space-y-2 text-sm text-gray-700">
            <li>Navigate to the backend directory: <code className="bg-gray-200 px-2 py-1 rounded">cd backend</code></li>
            <li>Install dependencies: <code className="bg-gray-200 px-2 py-1 rounded">pip install -r requirements.txt</code></li>
            <li>Run the training script: <code className="bg-gray-200 px-2 py-1 rounded">python train_model.py</code></li>
            <li>Wait for training to complete (this may take a few minutes)</li>
            <li>Once trained, restart the Flask server: <code className="bg-gray-200 px-2 py-1 rounded">python app.py</code></li>
          </ol>
        </div>

        {/* System Status */}
        <div className="mt-8 grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="p-4 bg-white border rounded-lg">
            <p className="text-sm text-gray-600 mb-1">Backend Status</p>
            <p className="text-lg font-bold text-green-600">🟢 Running</p>
          </div>

          <div className="p-4 bg-white border rounded-lg">
            <p className="text-sm text-gray-600 mb-1">Model Status</p>
            <p className="text-lg font-bold text-blue-600">📊 Ready</p>
          </div>

          <div className="p-4 bg-white border rounded-lg">
            <p className="text-sm text-gray-600 mb-1">Dataset Status</p>
            <p className="text-lg font-bold text-yellow-600">
              {uploadResult ? '✅ Loaded' : '⚠️ Not Loaded'}
            </p>
          </div>
        </div>

        {/* Data Sources */}
        <div className="mt-8 p-6 bg-blue-50 rounded-lg">
          <h3 className="text-lg font-bold mb-3 text-gray-800">Recommended Data Sources</h3>
          <ul className="space-y-2 text-sm text-gray-700">
            <li>
              🔗 <a 
                href="https://data.cityofchicago.org/Public-Safety/Crimes-2001-to-Present/ijzp-q8t2" 
                target="_blank" 
                rel="noopener noreferrer"
                className="text-primary hover:underline"
              >
                Chicago Crime Data (2001 - Present)
              </a>
            </li>
            <li>
              🔗 <a 
                href="https://catalog.data.gov/dataset?tags=crime" 
                target="_blank" 
                rel="noopener noreferrer"
                className="text-primary hover:underline"
              >
                Data.gov - Crime Datasets
              </a>
            </li>
            <li>
              🔗 <a 
                href="https://www.kaggle.com/datasets?search=crime" 
                target="_blank" 
                rel="noopener noreferrer"
                className="text-primary hover:underline"
              >
                Kaggle - Crime Datasets
              </a>
            </li>
          </ul>
        </div>
      </div>
    </div>
  );
};

export default AdminPanel;
