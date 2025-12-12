# 🚨 AI-Based Crime Prediction and Emergency Response System

A comprehensive full-stack web application that leverages Machine Learning to predict crime probabilities and provide emergency response capabilities. Built with React frontend and Flask backend, this system helps law enforcement agencies and citizens make informed decisions about safety.

## 📋 Table of Contents

- [Overview](#overview)
- [Features](#features)
- [Tech Stack](#tech-stack)
- [Project Structure](#project-structure)
- [Installation](#installation)
- [Usage](#usage)
- [API Endpoints](#api-endpoints)
- [Machine Learning Model](#machine-learning-model)
- [Components](#components)
- [Dataset](#dataset)
- [Contributing](#contributing)
- [License](#license)

## 🌟 Overview

This AI-powered crime prediction system analyzes historical crime data from India to predict crime probabilities based on location, time, and various other factors. The system provides:

- **Real-time Crime Prediction**: Predict crime likelihood based on geographical and temporal factors
- **Emergency Response**: Quick access to emergency services with SOS functionality
- **Interactive Dashboard**: Visualize crime statistics, trends, and hotspots
- **Crime Heatmaps**: Geographic visualization of crime-prone areas
- **Statistical Analysis**: Comprehensive crime analytics and insights

## ✨ Features

### Core Features

1. **Crime Prediction**
   - ML-based prediction using location (latitude/longitude)
   - Time-based analysis (hour, day, month)
   - Risk level assessment (High/Low)
   - Confidence scores for predictions

2. **Emergency Response System**
   - One-click SOS button
   - Geolocation-based emergency services
   - Nearest police station finder
   - Real-time emergency alerts

3. **Interactive Dashboard**
   - Crime statistics overview
   - Visual analytics with charts and graphs
   - Crime type distribution
   - Temporal trends analysis

4. **Crime Heatmap**
   - Geographic visualization using Leaflet.js
   - Interactive map interface
   - Crime hotspot identification
   - Location-based insights

5. **Admin Panel**
   - Upload crime datasets
   - Model management
   - System statistics
   - Data preprocessing

## 🛠️ Tech Stack

### Frontend
- **React 18.2.0**: Modern UI library
- **React Router DOM**: Client-side routing
- **Chart.js**: Data visualization
- **React-Leaflet**: Interactive maps
- **Axios**: HTTP client
- **Tailwind CSS**: Utility-first CSS framework
- **PostCSS & Autoprefixer**: CSS processing

### Backend
- **Flask 2.3.2**: Python web framework
- **Flask-CORS**: Cross-origin resource sharing
- **Scikit-learn 1.3.0**: Machine learning library
- **Pandas 2.0.3**: Data manipulation
- **NumPy 1.24.3**: Numerical computing
- **Joblib**: Model persistence
- **Matplotlib & Seaborn**: Data visualization
- **Python-dotenv**: Environment variables
- **Gunicorn**: Production WSGI server

## 📁 Project Structure

```
Crime Prediction/
│
├── backend/                          # Flask Backend
│   ├── app.py                       # Main Flask application
│   ├── simple_app.py                # Simplified Flask app
│   ├── test_api.py                  # API testing script
│   ├── requirements.txt             # Python dependencies
│   ├── crime_dataset_india.csv      # Original dataset
│   ├── processed_crime_data_india.csv  # Preprocessed data
│   ├── indian_crime_data_preprocessing.ipynb  # Data preprocessing notebook
│   ├── models/                      # Trained ML models
│   │   └── crime_prediction_model_india.pkl
│   └── uploads/                     # Uploaded files directory
│
├── frontend/                        # React Frontend
│   ├── public/
│   │   └── index.html              # HTML template
│   ├── src/
│   │   ├── App.js                  # Main React component
│   │   ├── App.css                 # Application styles
│   │   ├── index.js                # Entry point
│   │   ├── index.css               # Global styles
│   │   └── components/             # React components
│   │       ├── Dashboard.js        # Main dashboard
│   │       ├── PredictionForm.js   # Crime prediction form
│   │       ├── EmergencyResponse.js # Emergency services
│   │       ├── CrimeHeatmap.js     # Geographic heatmap
│   │       ├── CrimeCharts.js      # Statistical charts
│   │       ├── AdminPanel.js       # Admin interface
│   │       └── About.js            # About page
│   ├── package.json                # Node dependencies
│   ├── tailwind.config.js          # Tailwind configuration
│   ├── postcss.config.js           # PostCSS configuration
│   └── build/                      # Production build
│
└── start.bat                        # Windows startup script
```

## 🚀 Installation

### Prerequisites

- **Node.js** (v14 or higher)
- **Python** (v3.8 or higher)
- **npm** or **yarn**
- **pip** (Python package manager)

### Step 1: Clone the Repository

```bash
git clone <repository-url>
cd "Crime Prediction"
```

### Step 2: Backend Setup

```bash
# Navigate to backend directory
cd backend

# Create virtual environment (optional but recommended)
python -m venv venv
venv\Scripts\activate  # On Windows
# source venv/bin/activate  # On Linux/Mac

# Install Python dependencies
pip install -r requirements.txt
```

### Step 3: Frontend Setup

```bash
# Navigate to frontend directory
cd frontend

# Install Node dependencies
npm install
```

### Step 4: Train the Model

Before running the application, you need to train the machine learning model:

1. Open `backend/indian_crime_data_preprocessing.ipynb` in Jupyter Notebook
2. Run all cells to:
   - Load and preprocess the crime dataset
   - Train the prediction model
   - Save the model to `backend/models/crime_prediction_model_india.pkl`

Alternatively, if the model is already trained and saved, you can skip this step.

### Step 5: Environment Configuration

Create a `.env` file in the `backend` directory (optional):

```env
SECRET_KEY=your-secret-key-here
FLASK_ENV=development
```

## 💻 Usage

### Option 1: Using the Startup Script (Windows)

The easiest way to start both servers:

```bash
start.bat
```

This will:
- Start the Flask backend on `http://localhost:5000`
- Start the React frontend on `http://localhost:3000`
- Open two separate command windows

### Option 2: Manual Start

#### Start Backend

```bash
cd backend
python app.py
```

The backend will run on `http://localhost:5000`

#### Start Frontend

In a new terminal:

```bash
cd frontend
npm start
```

The frontend will open automatically at `http://localhost:3000`

### Option 3: Production Build

#### Backend (Production)

```bash
cd backend
gunicorn -w 4 -b 0.0.0.0:5000 app:app
```

#### Frontend (Production)

```bash
cd frontend
npm run build
# Serve the build folder with a static server
```

## 🔌 API Endpoints

### Base URL: `http://localhost:5000`

#### 1. Home
- **GET** `/`
- Returns API information and available endpoints

#### 2. Crime Prediction
- **POST** `/predict`
- Predicts crime probability based on location and time

**Request Body:**
```json
{
  "latitude": 28.6139,
  "longitude": 77.2090,
  "hour": 22,
  "day_of_week": 5,
  "month": 11
}
```

**Response:**
```json
{
  "prediction": "High",
  "probability": 0.85,
  "risk_level": "High",
  "confidence": 0.85,
  "location": {
    "latitude": 28.6139,
    "longitude": 77.2090
  }
}
```

#### 3. Emergency Services
- **POST** `/emergency`
- Finds nearest police station and emergency contacts

**Request Body:**
```json
{
  "latitude": 28.6139,
  "longitude": 77.2090
}
```

#### 4. Crime Statistics
- **GET** `/statistics`
- Returns aggregated crime statistics

**Response:**
```json
{
  "total_crimes": 10000,
  "crime_by_type": {...},
  "crime_by_city": {...},
  "trends": {...}
}
```

#### 5. Crime Hotspots
- **GET** `/hotspots`
- Returns geographic crime hotspot data

#### 6. Upload Dataset
- **POST** `/upload`
- Upload new crime dataset for analysis

**Request:** Multipart form data with file

## 🤖 Machine Learning Model

### Model Architecture

The system uses a **Random Forest Classifier** with the following characteristics:

#### Features Used:
1. **Geographic Features:**
   - Latitude
   - Longitude

2. **Temporal Features:**
   - Hour of day (0-23)
   - Day of week (0-6)
   - Month (1-12)
   - Is weekend (binary)
   - Is high-risk time (22:00-06:00)

3. **Crime-Related Features:**
   - Crime priority (normalized)
   - City (encoded)
   - Crime description (encoded)
   - Victim gender (encoded)
   - Weapon used (encoded)
   - Crime domain (encoded)
   - Police deployed (encoded)
   - Case closed status (encoded)

#### Model Training Process:

1. **Data Preprocessing:**
   - Handle missing values
   - Encode categorical variables
   - Feature scaling and normalization
   - Create derived features (weekend, high-risk time)

2. **Training:**
   - Algorithm: Random Forest Classifier
   - Cross-validation for hyperparameter tuning
   - Train-test split: 80-20

3. **Evaluation Metrics:**
   - Accuracy
   - Precision
   - Recall
   - F1 Score
   - Confusion Matrix

4. **Model Persistence:**
   - Saved using Joblib
   - Includes model, preprocessor, encoders, and feature columns

### Preprocessing Pipeline

The `indian_crime_data_preprocessing.ipynb` notebook performs:

1. Data loading and exploration
2. Missing value imputation
3. Categorical encoding (Label Encoding)
4. Feature engineering
5. Data normalization
6. Model training and evaluation
7. Model serialization

## 🧩 Components

### Frontend Components

#### 1. Dashboard.js
- Main landing page
- Displays crime statistics overview
- Shows recent trends and insights
- Quick access to all features

#### 2. PredictionForm.js
- Input form for crime prediction
- Location picker (latitude/longitude)
- Time selection (hour, day, month)
- Displays prediction results with risk levels

#### 3. EmergencyResponse.js
- Emergency SOS functionality
- Geolocation-based services
- Nearest police station finder
- Emergency contact numbers
- Real-time alerts

#### 4. CrimeHeatmap.js
- Interactive map using Leaflet
- Crime density visualization
- Hotspot markers
- Location-based filtering

#### 5. CrimeCharts.js
- Statistical visualizations using Chart.js
- Bar charts, line charts, pie charts
- Crime type distribution
- Temporal analysis

#### 6. AdminPanel.js
- Dataset upload functionality
- Model management
- System configuration
- Administrative controls

#### 7. About.js
- Project information
- Feature descriptions
- Contact information
- Documentation links

### Backend Components

#### app.py
Main Flask application with:
- API route handlers
- Model loading and prediction logic
- Data processing functions
- Error handling
- CORS configuration

## 📊 Dataset

### Indian Crime Dataset

The system uses a comprehensive crime dataset from India containing:

**Columns:**
- City
- Crime Description
- Victim Gender
- Weapon Used
- Crime Domain
- Police Deployed
- Case Closed
- Latitude
- Longitude
- Date/Time information

**Preprocessing:**
- Data cleaning and validation
- Missing value handling
- Categorical encoding
- Feature engineering
- Normalization and scaling

**File Locations:**
- Original: `backend/crime_dataset_india.csv`
- Processed: `backend/processed_crime_data_india.csv`

## 🔐 Security Considerations

- Environment variables for sensitive data
- CORS configuration for API security
- Input validation and sanitization
- Secure file upload handling
- Error handling without exposing sensitive information

## 🧪 Testing

### Backend Testing

```bash
cd backend
python test_api.py
```

### Frontend Testing

```bash
cd frontend
npm test
```

## 🚧 Future Enhancements

1. **Advanced ML Models:**
   - Deep learning models (LSTM, GRU)
   - Ensemble methods
   - Real-time model retraining

2. **Additional Features:**
   - User authentication and authorization
   - Multi-language support
   - Mobile application
   - SMS/Email alerts
   - Historical crime analysis

3. **Integration:**
   - Integration with real police databases
   - Weather data integration
   - Social media sentiment analysis
   - Live news feed integration

4. **Performance:**
   - Caching mechanisms
   - Database optimization
   - Load balancing
   - CDN integration

## 🤝 Contributing

Contributions are welcome! Please follow these steps:

1. Fork the repository
2. Create a feature branch (`git checkout -b feature/AmazingFeature`)
3. Commit your changes (`git commit -m 'Add some AmazingFeature'`)
4. Push to the branch (`git push origin feature/AmazingFeature`)
5. Open a Pull Request

## 📝 License

This project is licensed under the MIT License - see the LICENSE file for details.

## 👨‍💻 Developer

**Made with ❤️ by Akshita**

## 📧 Contact

For questions, suggestions, or issues, please open an issue on the GitHub repository.

## 🙏 Acknowledgments

- Indian crime data providers
- Open-source community
- Contributors and testers
- Machine learning frameworks and libraries

---

**Note:** This is an educational project for demonstration purposes. For production use, please ensure proper data privacy, security measures, and compliance with local regulations.
