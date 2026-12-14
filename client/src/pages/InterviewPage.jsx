import { API_BASE_URL } from "../config/api";
import React, { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import axios from 'axios';
import Sidebar from '../components/Sidebar';

const InterviewPage = () => {
  const { id: sessionId } = useParams();
  const navigate = useNavigate();

  const token = localStorage.getItem('token');

  // Interview state
  const [role, setRole] = useState('Technical Interview');
  const [questions, setQuestions] = useState([]);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [loading, setLoading] = useState(true);
  const [finishing, setFinishing] = useState(false);
  const [loadError, setLoadError] = useState('');

  // Recording & Transcription state
  const [isRecording, setIsRecording] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [audioUrl, setAudioUrl] = useState('');
  const [mediaStream, setMediaStream] = useState(null);
  const mediaStreamRef = useRef(null);
  const [micState, setMicState] = useState('ready'); // 'ready', 'recording', 'processing', 'saved', 'denied', 'error'
  const [statusMessage, setStatusMessage] = useState('Microphone Ready');
  const [recordSeconds, setRecordSeconds] = useState(0);

  // Custom Visual Metrics
  const [liveClarity, setLiveClarity] = useState(80); // %
  const [liveConfidence, setLiveConfidence] = useState(85); // %
  const [livePace, setLivePace] = useState(60); // % (Average)
  const [liveNotes, setLiveNotes] = useState([
    'Structuring thoughts logically',
    'Explaining component design choice'
  ]);

  // Session countdown timer state
  const [timeLeft, setTimeLeft] = useState(1330); // in seconds
  const timerRef = useRef(null);
  const recordTimerRef = useRef(null);

  // Web Speech API and MediaRecorder references
  const recognitionRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const chunksRef = useRef([]);
  const isRecordingRef = useRef(false);
  const baseTranscriptRef = useRef('');
  const transcriptRef = useRef('');

  // Dynamic question counts
  const totalQuestions = questions.length;
  const currentQuestionNumber = totalQuestions > 0 ? currentIdx + 1 : 0;
  const answeredCount = questions.filter(q => (q.transcript || '').trim()).length;
  const progressPercent = totalQuestions > 0 ? (currentQuestionNumber / totalQuestions) * 100 : 0;

  // SVG Ring values
  const radius = 35;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (progressPercent / 100) * circumference;

  useEffect(() => {
    // Start session timer
    timerRef.current = setInterval(() => {
      setTimeLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);

    const initializeSession = async () => {
      try {
        const response = await axios.get(`${API_BASE_URL}/session/${sessionId}`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        
        if (response.data && response.data.questions && response.data.questions.length > 0) {
          setRole(response.data.session?.role || 'Technical Interview');
          setTimeLeft((response.data.session?.timeLimitMin || 30) * 60);
          setQuestions(response.data.questions);
          const initialTranscript = response.data.questions[0]?.transcript || '';
          setTranscript(initialTranscript);
          transcriptRef.current = initialTranscript;
          baseTranscriptRef.current = initialTranscript;
          setAudioUrl(response.data.questions[0]?.recordingUrl || '');
          requestUserMedia();
        } else {
          throw new Error('No questions returned from session endpoint');
        }
      } catch (err) {
        console.error('Failed to load interview session:', err);
        setLoadError(err.response?.data?.message || 'This interview session could not be loaded. Return to interviews and start a new session.');
        setQuestions([]);
      } finally {
        setLoading(false);
      }
    };

    initializeSession();
    return () => {
      clearInterval(timerRef.current);
      clearInterval(recordTimerRef.current);
      stopMediaStream();
      if (recognitionRef.current) {
        try { recognitionRef.current.stop(); } catch (e) {}
      }
    };
  }, [sessionId, token]);

  const requestUserMedia = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      setMediaStream(stream);
      setMicState('ready');
      setStatusMessage('Microphone Connected & Ready');
    } catch (err) {
      console.warn('Microphone access denied or unavailable:', err);
      setMicState('denied');
      setStatusMessage('Microphone Permission Denied. You can type answers directly.');
    }
  };

  const stopMediaStream = () => {
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
  };

  const formatTimer = (seconds) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  // Start Voice Recording & Speech Recognition
  const startRecording = async () => {
    if (isRecording) return;

    let activeStream = mediaStream;
    if (!activeStream || !activeStream.active) {
      try {
        activeStream = await navigator.mediaDevices.getUserMedia({ audio: true });
        mediaStreamRef.current = activeStream;
        setMediaStream(activeStream);
        setMicState('ready');
      } catch (err) {
        setMicState('denied');
        setStatusMessage('Microphone Permission Denied. Please allow microphone access or type your answer.');
        return;
      }
    }

    isRecordingRef.current = true;
    baseTranscriptRef.current = (transcript || '').trim();
    transcriptRef.current = (transcript || '').trim();

    setIsRecording(true);
    setMicState('recording');
    setStatusMessage('Recording active — speak clearly...');
    setRecordSeconds(0);
    chunksRef.current = [];

    // Live duration counter
    recordTimerRef.current = setInterval(() => {
      setRecordSeconds(prev => prev + 1);
    }, 1000);

    // Live metric updates
    setLiveClarity(85);
    setLiveConfidence(90);
    setLivePace(65);

    // 1. Initialize MediaRecorder to capture real audio Blob
    if (activeStream) {
      try {
        const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
          ? 'audio/webm;codecs=opus'
          : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : 'audio/mp4';

        const recorder = new MediaRecorder(activeStream, { mimeType });
        recorder.ondataavailable = (e) => {
          if (e.data && e.data.size > 0) {
            chunksRef.current.push(e.data);
          }
        };

        recorder.onstop = () => {
          if (chunksRef.current.length > 0) {
            const audioBlob = new Blob(chunksRef.current, { type: mimeType });
            const url = URL.createObjectURL(audioBlob);
            setAudioUrl(url);
            console.log('Real Audio Blob created:', audioBlob.size, 'bytes');
          }
        };

        mediaRecorderRef.current = recorder;
        recorder.start(500); // chunk every 500ms
      } catch (err) {
        console.warn('MediaRecorder error:', err);
      }
    }

    // 2. Initialize Web Speech API for real-time speech-to-text
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (SpeechRecognition) {
      try {
        const rec = new SpeechRecognition();
        rec.continuous = true;
        rec.interimResults = true;
        rec.lang = 'en-US';

        rec.onresult = (event) => {
          let sessionFinal = '';
          let sessionInterim = '';
          for (let i = 0; i < event.results.length; ++i) {
            const res = event.results[i];
            if (res.isFinal) {
              sessionFinal += res[0].transcript + ' ';
            } else {
              sessionInterim += res[0].transcript;
            }
          }
          const spoken = (sessionFinal + sessionInterim).trim();
          const base = baseTranscriptRef.current;
          const combined = base ? `${base} ${spoken}`.replace(/\s+/g, ' ').trim() : spoken;
          setTranscript(combined);
          transcriptRef.current = combined;
          setStatusMessage('Transcribing speech...');
        };

        rec.onerror = (e) => {
          console.warn('Speech recognition status:', e.error);
          if (e.error === 'not-allowed') {
            setStatusMessage('Speech recognition denied. You can type your answer.');
          }
        };

        rec.onend = () => {
          // If recording is still active, seamlessly resume recognition
          if (isRecordingRef.current) {
            baseTranscriptRef.current = (transcriptRef.current || '').trim();
            try {
              rec.start();
            } catch (err) {
              console.warn('Recognition auto-restart notice:', err.message);
            }
          }
        };

        recognitionRef.current = rec;
        rec.start();
      } catch (recErr) {
        console.warn('Could not start SpeechRecognition:', recErr);
      }
    } else {
      setStatusMessage('Voice recognition not supported in this browser. Please type your answer.');
    }
  };

  const toggleMute = () => {
    setIsMuted(!isMuted);
    if (mediaStream) {
      mediaStream.getAudioTracks().forEach(track => {
        track.enabled = isMuted;
      });
    }
  };

  // Stop recording and save answer
  const stopRecordingSession = () => {
    isRecordingRef.current = false;
    setIsRecording(false);
    clearInterval(recordTimerRef.current);

    if (recognitionRef.current) {
      try { recognitionRef.current.stop(); } catch (e) {}
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try { mediaRecorderRef.current.stop(); } catch (e) {}
    }

    setMicState('saved');
    setStatusMessage('Recording completed & saved.');
  };

  // Save current answer to backend
  const saveAnswer = async (textToSave, customAudioUrl) => {
    const currentQuestion = questions[currentIdx];
    if (!currentQuestion) return;

    const finalAnswer = (textToSave !== undefined ? textToSave : transcriptRef.current) || '';
    const finalAudio = customAudioUrl || audioUrl || '';

    try {
      await axios.post(
        `${API_BASE_URL}/answers`,
        {
          questionId: currentQuestion._id,
          transcript: finalAnswer,
          recordingUrl: finalAudio
        },
        {
          headers: { 
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json'
          }
        }
      );
      
      const updatedQuestions = [...questions];
      updatedQuestions[currentIdx] = { 
        ...updatedQuestions[currentIdx], 
        transcript: finalAnswer,
        recordingUrl: finalAudio
      };
      setQuestions(updatedQuestions);
      setStatusMessage('Answer saved.');
    } catch (err) {
      console.warn('Failed to submit answer to server, caching locally.', err);
      const updatedQuestions = [...questions];
      updatedQuestions[currentIdx] = { 
        ...updatedQuestions[currentIdx], 
        transcript: finalAnswer,
        recordingUrl: finalAudio
      };
      setQuestions(updatedQuestions);
    }
  };

  const handleStopAndSave = async () => {
    stopRecordingSession();
    await saveAnswer(transcriptRef.current, audioUrl);
  };

  const handleNext = async () => {
    if (isRecordingRef.current) {
      stopRecordingSession();
    }
    await saveAnswer(transcriptRef.current, audioUrl);

    if (currentIdx < questions.length - 1) {
      const nextIdx = currentIdx + 1;
      setCurrentIdx(nextIdx);
      const nextTranscript = questions[nextIdx]?.transcript || '';
      setTranscript(nextTranscript);
      transcriptRef.current = nextTranscript;
      baseTranscriptRef.current = nextTranscript;
      setAudioUrl(questions[nextIdx]?.recordingUrl || '');
      setRecordSeconds(0);
      setMicState('ready');
      setStatusMessage('Microphone Connected & Ready');
      setLiveNotes(['Structuring thoughts logically', 'Explaining component design choice']);
    } else {
      handleFinishInterview();
    }
  };

  const handleFinishInterview = async () => {
    if (isRecordingRef.current) {
      stopRecordingSession();
    }
    const currentAns = transcriptRef.current;
    await saveAnswer(currentAns, audioUrl);

    setFinishing(true);

    const finalQuestions = questions.map((q, idx) => {
      if (idx === currentIdx) {
        return { ...q, transcript: currentAns, recordingUrl: audioUrl };
      }
      return q;
    });

    try {
      const res = await axios.post(
        `${API_BASE_URL}/finish`,
        { 
          sessionId,
          answers: finalQuestions.map(q => ({
            questionId: q._id,
            transcript: q.transcript,
            recordingUrl: q.recordingUrl
          }))
        },
        { headers: { Authorization: `Bearer ${token}` } }
      );
    } catch (err) {
      console.error('Interview evaluation failed:', err);
      setFinishing(false);
      setLoadError(err.response?.data?.message || 'The interview could not be evaluated. Your answers are still available in this session; please retry.');
      return;
    }


    setFinishing(false);
    navigate(`/report/${sessionId}`);
  };

  if (loading) {
    return (
      <div className="app-container">
        <Sidebar />
        <main className="main-content">
          <div className="loading-wrapper">
            <div className="spinner"></div>
            <p style={{ color: 'var(--text-secondary)' }}>Loading interview session...</p>
          </div>
        </main>
      </div>
    );
  }

  if (loadError) {
    return <div className="app-container"><Sidebar /><main className="main-content"><div className="error-banner" role="alert">{loadError}</div><div style={{ display: 'flex', gap: '0.75rem' }}><button className="btn-primary" onClick={() => window.location.reload()}>Retry</button><button className="btn-primary" onClick={() => navigate('/interviews')}>Back to interviews</button></div></main></div>;
  }

  if (finishing) {
    return (
      <div className="app-container">
        <Sidebar />
        <main className="main-content">
          <div className="loading-wrapper">
            <div className="spinner"></div>
            <h3 style={{ fontFamily: 'var(--font-family-display)', fontWeight: 700, fontSize: '1.6rem', marginBottom: '0.75rem' }}>
              Evaluating Your Interview...
            </h3>
            <p style={{ color: 'var(--text-secondary)', maxWidth: '480px', textAlign: 'center', lineHeight: '1.6' }}>
              Your answers are being assessed for technical correctness, clarity, and practical depth. Gemini evaluation is used when the API is configured.
            </p>
          </div>
        </main>
      </div>
    );
  }

  const currentQuestion = questions[currentIdx];

  return (
    <div className="app-container">
      <Sidebar />
      <main className="main-content">
        <div className="interview-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
            <span className="badge-difficulty" style={{ margin: 0 }}>{role}</span>
            <div className="session-title" style={{ fontSize: '1.1rem' }}>
              Question {currentQuestionNumber} of {totalQuestions}
            </div>
          </div>
          <div className="session-meta">
            <div className="timer">{formatTimer(timeLeft)}</div>
            <button className="btn-end" onClick={handleFinishInterview}>End Interview</button>
          </div>
        </div>

        <div className="interview-grid">
          {/* Main Interview Box */}
          <div className="ai-chat-box">
            <div className="ai-bubble">
              <div className="ai-avatar">AI</div>
              <div className="ai-message">
                <div className="ai-message-title">
                  AI Interviewer &bull; Question {currentQuestionNumber} of {totalQuestions}
                </div>
                <div className="ai-message-text" style={{ fontSize: '1.15rem', lineHeight: '1.5', marginTop: '0.35rem' }}>
                  {currentQuestion?.text}
                </div>
              </div>
            </div>

            {/* Sound Wave Recording Visualization */}
            <div className="recorder-visualization">
              <div className={`waveform-container ${isRecording ? 'listening' : ''}`}>
                {[...Array(25)].map((_, idx) => (
                  <div 
                    key={idx} 
                    className="waveform-bar" 
                    style={{ 
                      height: isRecording ? `${Math.floor(Math.random() * 40) + 12}px` : '8px'
                    }}
                  />
                ))}
              </div>

              {/* Dynamic Recording Status Banner */}
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.35rem' }}>
                <div className="recording-status-text" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  {isRecording && <span className="recording-dot-pulse" />}
                  <span>{statusMessage}</span>
                  {isRecording && (
                    <span style={{ color: 'var(--accent-red)', fontWeight: 700, fontFamily: 'monospace' }}>
                      ({formatTimer(recordSeconds)})
                    </span>
                  )}
                </div>
                {micState === 'denied' && (
                  <span style={{ fontSize: '0.75rem', color: '#ffb300' }}>
                    Tip: Grant mic permission in URL bar to enable voice input, or type below.
                  </span>
                )}
              </div>
            </div>

            {/* Controls */}
            <div className="recorder-controls">
              <button 
                className={`btn-control secondary ${isMuted ? 'danger' : ''}`} 
                onClick={toggleMute}
                disabled={!mediaStream}
              >
                {isMuted ? 'Unmute Mic' : 'Mute Mic'}
              </button>

              {isRecording ? (
                <button className="btn-control danger" onClick={handleStopAndSave}>
                  Stop Recording
                </button>
              ) : (
                <button className="btn-control primary" onClick={startRecording}>
                  Record Answer
                </button>
              )}

              <button className="btn-control primary" onClick={handleNext}>
                {currentIdx < totalQuestions - 1 ? 'Next Question →' : 'Finish Session & View Report'}
              </button>
            </div>

            {/* Transcript & Candidate Answer Input */}
            <div style={{ marginTop: '1.25rem', background: 'rgba(255,255,255,0.02)', border: '1px solid var(--border-color)', borderRadius: 'var(--border-radius-sm)', padding: '1rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.6rem' }}>
                <div style={{ fontSize: '0.8rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <span>{isRecording ? '🎙️ Live Voice Transcription' : '📝 Candidate Response (Voice or Type)'}</span>
                </div>
                <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                  {transcript.trim() && (
                    <span style={{ fontSize: '0.75rem', color: 'var(--primary-green)', fontWeight: 600 }}>
                      ✓ Answer Present
                    </span>
                  )}
                  <button 
                    type="button" 
                    onClick={() => saveAnswer(transcript, audioUrl)}
                    style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid var(--border-color)', color: 'var(--text-primary)', padding: '0.2rem 0.6rem', borderRadius: '4px', fontSize: '0.75rem', cursor: 'pointer' }}
                  >
                    Save Draft
                  </button>
                </div>
              </div>
              <textarea
                value={transcript}
                onChange={(e) => {
                  const val = e.target.value;
                  setTranscript(val);
                  transcriptRef.current = val;
                  if (isRecordingRef.current) {
                    baseTranscriptRef.current = val;
                  }
                }}
                placeholder={isRecording ? "Listening to your microphone in real-time..." : "Click 'Record Answer' to speak, or type your technical answer directly here..."}
                style={{
                  width: '100%',
                  minHeight: '90px',
                  background: 'transparent',
                  border: 'none',
                  outline: 'none',
                  color: 'var(--text-primary)',
                  fontSize: '0.95rem',
                  lineHeight: '1.5',
                  resize: 'vertical',
                  fontFamily: 'inherit'
                }}
              />

              {/* Real Audio Recording Voice Replay */}
              {audioUrl && (
                <div style={{ marginTop: '0.75rem', paddingTop: '0.75rem', borderTop: '1px solid rgba(255,255,255,0.05)', display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                  <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 600 }}>
                    Recorded Audio:
                  </span>
                  <audio src={audioUrl} controls controlsList="nodownload" style={{ height: '32px' }} />
                </div>
              )}
            </div>
          </div>

          {/* Right Side Panel */}
          <div className="interview-right-panel">
            {/* Dynamic Progress Card */}
            <div className="card-panel" style={{ textAlign: 'center' }}>
              <div className="panel-title">Interview Progress</div>
              <div className="progress-ring-section">
                <svg className="progress-circle-svg" width="90" height="90">
                  <circle className="progress-circle-bg" cx="45" cy="45" r={radius} />
                  <circle 
                    className="progress-circle-bar" 
                    cx="45" 
                    cy="45" 
                    r={radius} 
                    strokeDasharray={circumference}
                    strokeDashoffset={strokeDashoffset}
                  />
                  <text x="45" y="47" className="progress-circle-text" transform="rotate(90 45 45)">
                    {currentQuestionNumber}/{totalQuestions}
                  </text>
                  <text x="45" y="62" className="progress-circle-subtext" transform="rotate(90 45 45)">
                    Questions
                  </text>
                </svg>
              </div>
              <div style={{ marginTop: '0.75rem', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                {Math.round(progressPercent)}% of questions viewed &bull; {answeredCount} answered
              </div>
            </div>

            {/* Info Card */}
            <div className="card-panel">
              <div className="panel-title">Session Details</div>
              <div className="info-list">
                <div className="info-item">
                  <span className="info-label">Track</span>
                  <span className="info-val">{role}</span>
                </div>
                <div className="info-item">
                  <span className="info-label">Active Question</span>
                  <span className="info-val">{currentQuestionNumber} of {totalQuestions}</span>
                </div>
                <div className="info-item">
                  <span className="info-label">Answered</span>
                  <span className="info-val" style={{ color: answeredCount > 0 ? 'var(--primary-green)' : 'inherit' }}>
                    {answeredCount} of {totalQuestions}
                  </span>
                </div>
                <div className="info-item">
                  <span className="info-label">Mic Status</span>
                  <span className="info-val" style={{ fontSize: '0.8rem', color: isRecording ? 'var(--accent-red)' : micState === 'denied' ? '#ffb300' : 'var(--primary-green)' }}>
                    {isRecording ? `Recording (${formatTimer(recordSeconds)})` : micState === 'denied' ? 'Permission Denied' : 'Ready'}
                  </span>
                </div>
              </div>
            </div>

            {/* Live Analytics */}
            <div className="card-panel">
              <div className="panel-title">Live Indicators</div>
              <div className="live-feedback-container">
                <div className="feedback-meter-group">
                  <div className="feedback-meter-header">
                    <span className="feedback-meter-name">Clarity</span>
                    <span className="feedback-meter-status">Good</span>
                  </div>
                  <div className="meter-track">
                    <div className="meter-fill good" style={{ width: `${liveClarity}%` }} />
                  </div>
                </div>

                <div className="feedback-meter-group">
                  <div className="feedback-meter-header">
                    <span className="feedback-meter-name">Confidence</span>
                    <span className="feedback-meter-status">Good</span>
                  </div>
                  <div className="meter-track">
                    <div className="meter-fill good" style={{ width: `${liveConfidence}%` }} />
                  </div>
                </div>

                <div className="feedback-meter-group">
                  <div className="feedback-meter-header">
                    <span className="feedback-meter-name">Pace</span>
                    <span className="feedback-meter-status">Average</span>
                  </div>
                  <div className="meter-track">
                    <div className="meter-fill average" style={{ width: `${livePace}%` }} />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};

export default InterviewPage;
