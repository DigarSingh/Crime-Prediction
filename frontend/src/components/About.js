import React from 'react';

const About = () => {
  return (
    <div className="max-w-4xl mx-auto animate-fadeIn">
      <div className="p-8 bg-white rounded-lg shadow-lg">
        <h1 className="mb-6 text-4xl font-bold text-gray-800">
          About CrimeSafe AI
        </h1>
        
        <div className="prose max-w-none">
          <p className="mb-6 text-lg text-gray-600">
            CrimeSafe AI is an intelligent crime prediction and emergency response system that 
            leverages machine learning to predict crime-prone areas and provide real-time emergency assistance.
          </p>

          {/* Features */}
          <div className="mb-8">
            <h2 className="mb-4 text-2xl font-bold text-gray-800">Key Features</h2>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="p-4 rounded-lg bg-blue-50">
                <h3 className="mb-2 text-lg font-bold">🤖 AI-Powered Predictions</h3>
                <p className="text-sm text-gray-600">
                  Machine learning models trained on historical crime data to predict high-risk zones
                </p>
              </div>

              <div className="p-4 rounded-lg bg-green-50">
                <h3 className="mb-2 text-lg font-bold">🗺️ Interactive Heatmaps</h3>
                <p className="text-sm text-gray-600">
                  Visualize crime hotspots on interactive maps with real-time data
                </p>
              </div>

              <div className="p-4 rounded-lg bg-red-50">
                <h3 className="mb-2 text-lg font-bold">🚨 Emergency Response</h3>
                <p className="text-sm text-gray-600">
                  Instant access to nearby police stations and emergency services
                </p>
              </div>

              <div className="p-4 rounded-lg bg-purple-50">
                <h3 className="mb-2 text-lg font-bold">📊 Data Analytics</h3>
                <p className="text-sm text-gray-600">
                  Comprehensive crime statistics and trend analysis
                </p>
              </div>
            </div>
          </div>

          {/* Technology Stack */}
          <div className="mb-8">
            <h2 className="mb-4 text-2xl font-bold text-gray-800">Technology Stack</h2>
            <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
              <div>
                <h3 className="mb-2 font-bold text-primary">Frontend</h3>
                <ul className="space-y-1 text-sm text-gray-600">
                  <li>⚛️ React.js</li>
                  <li>🎨 Tailwind CSS</li>
                  <li>🗺️ Leaflet.js / React Leaflet</li>
                  <li>📊 Chart.js</li>
                  <li>🌐 Axios</li>
                </ul>
              </div>

              <div>
                <h3 className="mb-2 font-bold text-primary">Backend</h3>
                <ul className="space-y-1 text-sm text-gray-600">
                  <li>🐍 Python Flask</li>
                  <li>🤖 scikit-learn</li>
                  <li>📊 pandas & numpy</li>
                  <li>💾 joblib</li>
                  <li>📈 matplotlib</li>
                </ul>
              </div>

              <div>
                <h3 className="mb-2 font-bold text-primary">APIs & Services</h3>
                <ul className="space-y-1 text-sm text-gray-600">
                  <li>🗺️ Google Maps API</li>
                  <li>📍 Geolocation API</li>
                  <li>🏢 Google Places API</li>
                  <li>📊 REST API</li>
                </ul>
              </div>
            </div>
          </div>

          {/* How It Works */}
          <div className="mb-8">
            <h2 className="mb-4 text-2xl font-bold text-gray-800">How It Works</h2>
            <div className="space-y-4">
              <div className="flex items-start">
                <div className="flex items-center justify-center flex-shrink-0 w-8 h-8 mr-4 font-bold text-white rounded-full bg-primary">
                  1
                </div>
                <div>
                  <h3 className="mb-1 font-bold">Data Collection</h3>
                  <p className="text-sm text-gray-600">
                    Historical crime data is collected from public datasets (Chicago Crime Data, etc.)
                  </p>
                </div>
              </div>

              <div className="flex items-start">
                <div className="flex items-center justify-center flex-shrink-0 w-8 h-8 mr-4 font-bold text-white rounded-full bg-primary">
                  2
                </div>
                <div>
                  <h3 className="mb-1 font-bold">Data Preprocessing</h3>
                  <p className="text-sm text-gray-600">
                    Data is cleaned, normalized, and feature-engineered (time, location, crime type)
                  </p>
                </div>
              </div>

              <div className="flex items-start">
                <div className="flex items-center justify-center flex-shrink-0 w-8 h-8 mr-4 font-bold text-white rounded-full bg-primary">
                  3
                </div>
                <div>
                  <h3 className="mb-1 font-bold">Model Training</h3>
                  <p className="text-sm text-gray-600">
                    Random Forest classifier is trained to predict crime probability based on features
                  </p>
                </div>
              </div>

              <div className="flex items-start">
                <div className="flex items-center justify-center flex-shrink-0 w-8 h-8 mr-4 font-bold text-white rounded-full bg-primary">
                  4
                </div>
                <div>
                  <h3 className="mb-1 font-bold">Real-time Prediction</h3>
                  <p className="text-sm text-gray-600">
                    Users input location and time to get instant crime risk assessment
                  </p>
                </div>
              </div>

              <div className="flex items-start">
                <div className="flex items-center justify-center flex-shrink-0 w-8 h-8 mr-4 font-bold text-white rounded-full bg-primary">
                  5
                </div>
                <div>
                  <h3 className="mb-1 font-bold">Emergency Response</h3>
                  <p className="text-sm text-gray-600">
                    Google Maps API locates nearest police stations and provides directions
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Machine Learning Model */}
          <div className="p-6 mb-8 rounded-lg bg-gradient-to-r from-blue-50 to-indigo-50">
            <h2 className="mb-4 text-2xl font-bold text-gray-800">Machine Learning Model</h2>
            <div className="space-y-3 text-sm text-gray-700">
              <p><strong>Algorithm:</strong> Random Forest Classifier</p>
              <p><strong>Features:</strong> Latitude, Longitude, Hour, Day of Week, Month, Crime Type</p>
              <p><strong>Target:</strong> Binary classification (High-risk vs Low-risk)</p>
              <p><strong>Performance:</strong> ~94% accuracy on test data</p>
              <p><strong>Training Data:</strong> Chicago Crime Dataset (2001-Present)</p>
            </div>
          </div>

          {/* Use Cases */}
          <div className="mb-8">
            <h2 className="mb-4 text-2xl font-bold text-gray-800">Use Cases</h2>
            <ul className="space-y-2 text-gray-700">
              <li className="flex items-start">
                <span className="mr-2">👮</span>
                <span><strong>Law Enforcement:</strong> Optimize patrol routes based on predicted high-risk zones</span>
              </li>
              <li className="flex items-start">
                <span className="mr-2">🏙️</span>
                <span><strong>City Planning:</strong> Identify areas needing better lighting and security</span>
              </li>
              <li className="flex items-start">
                <span className="mr-2">🚶</span>
                <span><strong>Citizens:</strong> Check safety of routes before traveling</span>
              </li>
              <li className="flex items-start">
                <span className="mr-2">🏢</span>
                <span><strong>Businesses:</strong> Assess security needs for new locations</span>
              </li>
              <li className="flex items-start">
                <span className="mr-2">🎓</span>
                <span><strong>Research:</strong> Study crime patterns and prevention strategies</span>
              </li>
            </ul>
          </div>

          {/* Future Enhancements */}
          <div className="mb-8">
            <h2 className="mb-4 text-2xl font-bold text-gray-800">Future Enhancements</h2>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="p-4 rounded-lg bg-gray-50">
                <h3 className="mb-2 font-semibold">🧠 Deep Learning</h3>
                <p className="text-sm text-gray-600">
                  Implement LSTM networks for time-series crime prediction
                </p>
              </div>

              <div className="p-4 rounded-lg bg-gray-50">
                <h3 className="mb-2 font-semibold">💬 AI Chatbot</h3>
                <p className="text-sm text-gray-600">
                  OpenAI-powered chatbot for safety guidance and Q&A
                </p>
              </div>

              <div className="p-4 rounded-lg bg-gray-50">
                <h3 className="mb-2 font-semibold">📱 SMS Alerts</h3>
                <p className="text-sm text-gray-600">
                  Twilio integration for emergency SMS notifications
                </p>
              </div>

              <div className="p-4 rounded-lg bg-gray-50">
                <h3 className="mb-2 font-semibold">🎯 K-Means Clustering</h3>
                <p className="text-sm text-gray-600">
                  Advanced hotspot detection using clustering algorithms
                </p>
              </div>
            </div>
          </div>

          {/* Contact */}
          <div className="p-6 text-white rounded-lg bg-gradient-to-r from-primary to-secondary">
            <h2 className="mb-4 text-2xl font-bold">Get In Touch</h2>
            <p className="mb-4">
              Have questions or suggestions? We'd love to hear from you!
            </p>
            <div className="flex space-x-4">
              <a href="mailto:contact@crimesafe.ai" className="hover:underline">
                📧 Email
              </a>
              <a href="#" className="hover:underline">
                🐙 GitHub
              </a>
              <a href="#" className="hover:underline">
                🐦 Twitter
              </a>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default About;
