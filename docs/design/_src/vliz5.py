import sys, re
sys.stdout.reconfigure(encoding="utf-8")
full = open(r"C:\Users\youcefcheriet\D\sbg-ops-dashboard\docs\design\_src\vliz.txt", encoding="utf-8").read()
i = full.find("3.3. Highlights for the GUI development")
print(re.sub(r"\s+"," ", full[i:i+5200]))
