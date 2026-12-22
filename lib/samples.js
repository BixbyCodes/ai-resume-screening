// Built-in sample resumes (paper section B / IV-D): three test profiles.
// These are fictional people written for demonstration.

export const SAMPLE_RESUMES = [
  {
    id: 'ml-engineer',
    label: 'ML Engineer',
    expectedRole: 'Machine Learning Engineer',
    name: 'sample_ml_engineer.txt',
    text: `Aarav Mehta
Machine Learning Engineer | Bengaluru | aarav.mehta@example.com

SUMMARY
Machine learning engineer with 4 years of experience building, training and deploying deep learning models in production. Strong background in Python, statistics and model deployment.

SKILLS
Python, Machine Learning, Deep Learning, TensorFlow, PyTorch, scikit-learn, NumPy, Pandas, SQL, Docker, Model Deployment, Feature Engineering, Computer Vision, NLP

EXPERIENCE
Machine Learning Engineer, Fintech Analytics Pvt Ltd (2022 - Present)
- Built and deployed gradient boosting and neural network models for credit risk scoring using Python, scikit-learn and TensorFlow.
- Trained deep learning models in PyTorch for document classification; reduced inference latency by 40% through model optimisation.
- Packaged models with Docker and served them behind REST APIs; monitored drift and retrained on a weekly schedule.
- Wrote SQL and Pandas pipelines for feature engineering over 50M rows.

Data Science Intern, Retail Insights (2021 - 2022)
- Developed demand forecasting models and presented results to stakeholders.

EDUCATION
B.Tech in Computer Science (AIML), 2022

PROJECTS
- Image classification with convolutional neural networks (TensorFlow) reaching 94% accuracy.
- Resume screening using TF-IDF and cosine similarity in scikit-learn.`,
  },
  {
    id: 'full-stack',
    label: 'Full Stack Engineer',
    expectedRole: 'Full Stack Software Engineer',
    name: 'sample_full_stack.txt',
    text: `Riya Sharma
Full Stack Software Engineer | Remote | riya.sharma@example.com

SUMMARY
Full stack engineer with 3 years of experience shipping web products end to end, from React user interfaces to Node.js services and cloud deployment.

SKILLS
JavaScript, TypeScript, React, Node.js, Express, HTML, CSS, REST APIs, GraphQL, MongoDB, PostgreSQL, Git, Docker, AWS, CI/CD

EXPERIENCE
Full Stack Software Engineer, Commerce Cloud (2023 - Present)
- Built responsive React and TypeScript front ends and Node.js REST APIs backed by MongoDB.
- Designed a GraphQL layer that cut page load requests by 35%.
- Containerised services with Docker and automated deployments to AWS using CI/CD pipelines.

Software Developer, Web Studio (2021 - 2023)
- Developed HTML, CSS and JavaScript websites for clients; introduced Git workflows and code reviews.

EDUCATION
B.Tech in Information Technology, 2021

PROJECTS
- Real-time chat application with Node.js, WebSockets, React and MongoDB.
- Open-source contributions to a React component library.`,
  },
  {
    id: 'cybersecurity',
    label: 'Cybersecurity Analyst',
    expectedRole: 'Cybersecurity Analyst',
    name: 'sample_cybersecurity.txt',
    text: `Kabir Singh
Cybersecurity Analyst | Bengaluru | kabir.singh@example.com

SUMMARY
Security analyst with 3 years of experience in threat monitoring, incident response and vulnerability management for enterprise networks.

SKILLS
Cybersecurity, SIEM, Splunk, Incident Response, Penetration Testing, Vulnerability Assessment, Network Security, Firewalls, Threat Intelligence, Wireshark, Nmap, Burp Suite, Linux

EXPERIENCE
Cybersecurity Analyst, SecureNet Solutions (2023 - Present)
- Monitored security events in a SIEM (Splunk), triaged alerts and led incident response for phishing and malware cases.
- Ran vulnerability assessment scans and penetration testing on web applications; tracked remediation to closure.
- Configured firewalls and network security policies; analysed packet captures in Wireshark.
- Produced threat intelligence briefings for the security operations centre.

Security Intern, Infosec Labs (2022)
- Assisted with penetration testing and vulnerability reports.

EDUCATION
B.Tech in Computer Science, 2022

CERTIFICATIONS
CompTIA Security+, CEH`,
  },
];
