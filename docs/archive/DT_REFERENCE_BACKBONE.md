# Reference Backbone — Digital Twin Introduction
# Sources verified via Exa API (api.exa.ai), fetched 2026-02 session.
# Every entry below resolved to a real DOI/URL at retrieval time.

## A. Scale-model ship experiment as a digital twin (the closest prior art)

[A1] Fonseca, Í. A.; Gaspar, H. M.; de Mello, P. C.; Sasaki, H. A. U.
     "A Standards-Based Digital Twin of an Experiment with a Scale Model Ship."
     Computer-Aided Design, 2022. DOI: 10.1016/j.cad.2021.103191
     — 59 citations. NTNU + Universidade de São Paulo.
     — Scale model ship with dynamic positioning under artificial waves; open framework
       bound to visualisation, simulation, remote control; closes the loop between test
       and design by validating results against empirical data during operation.

[A2] Premraj, James.
     "Development of a Digital Twin for the Marine Cybernetics Lab: 3D visualization and
      simulation, online monitoring, and remote control."
     MSc thesis, NTNU, 2023. Handle: 11250/3092803
     — Unity 3D models of MC-lab vessels (CS Enterprise 1, CS Saucer, CS Arctic Drillship);
       motion bound to ROS simulators; virtual LiDAR/camera sensors.

[A3] "Digital-physical testbed for ship autonomy studies in the Marine Cybernetics
      Laboratory basin." arXiv:2505.06787, 2025.

[A4] "Development of an Online Ship Simulator to Represent the Dynamic Ship Responses in
      Regular Waves Using an Inertial Measurement Unit." OMAE2022-79278, 2022.

[A5] "Digital Twin of a Maneuvering Ship: Real-Time Estimation of Drift and Resistance
      Coefficients Based on Ship Motion and Rudder and Propeller Commands."
      OMAE2022-78714, 2022.

[A6] "Research on digital twin architecture of ship maneuverability simulation for system
      model." J. Phys. Conf. Ser. 2816:012021, 2024.

## B. Standards and data modelling for ship digital twins

[B1] "A Standards-Based Approach to Modelling of Digital Twin Ship Data — Assessment of
      current standards and methods for future standardisation." 2022. Handle: 11250/3035546

[B2] "Challenges when creating a cohesive digital twin ship: a data modelling perspective."
      Ship Technology Research, 2020. DOI: 10.1080/09377255.2020.1815140

[B3] "Open Framework For Digital Twin Ship Data: Case Studies On Handling Of Multiple
      Taxonomies And Navigation Simulation." IJME 165(A1), 2023. DOI: 10.5750/ijme.v165ia1.813

[B4] "An Analysis of the New ISO 23247 Series of Standards on Digital Twin Framework for
      Manufacturing." MSEC2023-101127, 2023. DOI: 10.1115/msec2023-101127

[B5] "Use Case Scenarios for Digital Twin Implementation Based on ISO 23247."
      NIST AMS 400-2, 2021. DOI: 10.6028/nist.ams.400-2

[B6] "Challenges Towards an Integrated Digital Twin Platform for Maritime Systems:
      Tackling Shifts in Data Ownership." OMAE2024-136483, 2024.

## C. Maturity, verification & validation of digital twins

[C1] Uhlenkamp, J.-F.; Baalsrud Hauge, J.; et al.
     "Digital Twins: A Maturity Model for Their Classification and Evaluation."
     IEEE Access, 2022. DOI: 10.1109/access.2022.3186353
     — Seven maturity categories: context, data, computing capabilities, model,
       integration, control, human-machine interaction (HMI). This is the rubric used
       in the audit's Digital-Twin Readiness scoring.

[C2] "A review of digital twin capabilities, technologies, and applications based on the
      maturity model." Advanced Engineering Informatics, 2024. DOI: 10.1016/j.aei.2024.102592

[C3] "Verification and validation of digital twins: a systematic literature review for
      manufacturing applications." Int. J. Production Research, 2024.
      DOI: 10.1080/00207543.2024.2357741

[C4] "Do you trust digital twins? A framework to support the development of trusted
      digital twins through verification and validation." 2025.
      DOI: 10.1080/00207543.2025.2524516

## D. Metrology, uncertainty and provenance (trust spine)

[D1] Maculotti, G.; Marschall, M.; Kok, G.; et al.
     "A Shared Metrological Framework for Trustworthy Virtual Experiments and Digital
      Twins." Metrology, 2024. DOI: 10.3390/metrology4030021
     — PTB / VSL / Politecnico di Torino. Measurement-uncertainty framing for twins.

[D2] "FAIR Digital Twins for Data-Intensive Research." Frontiers in Big Data, 2022.
     DOI: 10.3389/fdata.2022.883341

[D3] "Enhancing digital twin reliability using FAIR principles and data quality
      assessment." 2025. DOI: 10.21014/tc6-2025.068

[D4] "FAIR data pipeline: provenance-driven data management for traceable scientific
      workflows." Phil. Trans. R. Soc. A, 2022. PMC9376726

## E. Ship motion measurement with inertial sensors (the physics LO's app implements)

[E1] Han, C.; Hu, X.; Sun, D.
     "The influence of ship roll and pitch on absolute measurement of ship heave signals
      and its correction method." Ocean Engineering, 2025. DOI: 10.1016/j.oceaneng.2025.120468
     — Shanghai Maritime University. The key caveat: a single-point IMU's "heave" is
       contaminated by roll/pitch coupling with the sensor lever arm.

[E2] "Attitude and Heave Estimation for Ships using MEMS-based Inertial Measurements."
     IFAC-PapersOnLine, 2016. DOI: 10.1016/j.ifacol.2016.10.496

[E3] "Real-Time Telemetry System for Monitoring Motion of Ships Based on Inertial
      Sensors." Sensors, 2017. PMC5461072

[E4] "Low-cost vessel motion monitoring: Inertial measurement unit validation and
      calibration." 2024. DOI: 10.5821/mt.13164

[E5] "A Low-Cost Inertial Measurement Unit for Ship Motion Estimation." PACET 2024.
     DOI: 10.1109/pacet60398.2024.10497067

[E6] "Design and verification of the ship attitudes measuring and monitoring and analysis
      system." Ships and Offshore Structures, 2014. DOI: 10.1080/17445302.2014.912046

## F. Sensor fusion / state estimation (what a twin's estimator layer needs)

[F1] "A robust unscented Kalman filter and its application in estimating dynamic
      positioning ship motion states." J. Marine Science and Technology, 2019.
      DOI: 10.1007/s00773-019-00624-5

[F2] "Improving the Performance of Dynamic Ship Positioning Systems: A Review of
      Filtering and Estimation Techniques." JMSE 8(4):234, 2020. DOI: 10.3390/jmse8040234

[F3] "Navigation Attitude Prediction for Unmanned Surface Vessels in Wave Environments
      Using Improved Unscented Kalman Filter and Digital Twin Model." JMSE 13(5):932, 2025.
      DOI: 10.3390/jmse13050932

## G. Experimental uncertainty in towing-tank / basin testing (LO's own domain)

[G1] "Uncertainty Assessment for Towing Tank Tests With Example for Surface Combatant
      DTMB Model 5415." J. Ship Research 49(1):55, 2005. DOI: 10.5957/jsr.2005.49.1.55

[G2] "Uncertainty Analysis for Calm Water Tow Tank Measurements." J. Ship Research, 2017.
     DOI: 10.5957/josr.160072

[G3] "Uncertainty Analysis Study on Seakeeping Tests of Benchmark Model."
     IOP Conf. Ser. 1081:012021, 2022.

[G4] "Experimental Seakeeping and Uncertainty Analysis of Benchmark Ship Model in Regular
      Head and Beam Waves." Naše more, 2023. DOI: 10.17818/nm/2023/1.5

[G5] "Froude's Law of Similitude — Contemporary and Future Seakeeping Testing."
     IJME 153(A2), 2021. DOI: 10.5750/ijme.v153ia2.849

[G6] "Scale effects and full-scale ship hydrodynamics: A review." Ocean Engineering, 2022.
     DOI: 10.1016/j.oceaneng.2021.110496

## H. Online parameter identification / twin calibration (the missing loop)

[H1] "Real-time parameter updating for nonlinear digital twins using inverse mapping
      models and transient-based features." Nonlinear Dynamics, 2023.
      DOI: 10.1007/s11071-023-08354-5

[H2] "Uncertainty quantification in real-time parameter updating for digital twins using
      Bayesian inverse mapping models." Nonlinear Dynamics, 2024.
      DOI: 10.1007/s11071-024-10608-9

[H3] "Online Parameter Estimation in Digital Twins for Real-Time Condition Monitoring."
      IEEE Access, 2025. DOI: 10.1109/access.2025.3531983

[H4] "Data Assimilation for Online Calibration of Simulation Digital Twin."
      WSC 2024. DOI: 10.1109/wsc63780.2024.10838855
